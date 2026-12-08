import { Command, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Effect, Schema } from "effect"
import type { Actor } from "../../../../src/domain/Actor.ts"
import { Outcome, pending, refused } from "../../../../src/domain/Outcome.ts"
import { Team, teamProblem } from "../../../../src/domain/Team.ts"
import { Teams } from "../../../../src/Teams.ts"

// A product group's teams, seen by an admin. Each change waits on a pretend server for half a second.

const people: ReadonlyArray<Actor> = ["Ana Lima", "Bo Chen", "Cy Park", "Dee Okafor", "Eli Ross", "Fay Wu", "Gus Moreno", "Hana Sato"].map((name, i) => ({ id: `p${i}`, name, kind: "person" }))

const Change = Schema.Union([
	Schema.TaggedStruct("Create", { name: Schema.String }),
	Schema.TaggedStruct("Rename", { team: Schema.String, name: Schema.String }),
	Schema.TaggedStruct("Archive", { team: Schema.String, archived: Schema.Boolean }),
	Schema.TaggedStruct("Member", { team: Schema.String, person: Schema.String, member: Schema.Boolean }),
])

const Message = UiSchema.TaggedEnum({
	RequestedChange: { request: Schema.String, change: Change },
	CompletedServer: { request: Schema.String, change: Change },
})

const AskServer = Command.make("AskTeamsServer", { args: { request: Schema.String, change: Change } }, ({ request, change }) =>
	Effect.sleep("500 millis").pipe(Effect.as(Message.CompletedServer({ request, change }))),
)

export const TeamsDemo = Html.component({
	name: "TeamsDemo",
	model: Schema.Struct({ teams: Schema.Array(Team), outcome: Schema.NullOr(Outcome), made: Schema.Number }),
	message: Message,
}).make({
	init: () => ({
		teams: [
			{ id: "web", name: "Web", key: "WEB", members: ["p0", "p1", "p2", "p3"] },
			{ id: "mobile", name: "Mobile", key: "MOB", members: ["p4", "p5"] },
			{ id: "platform", name: "Platform", key: "PLT", members: ["p6"] },
			{ id: "growth", name: "Growth", members: ["p7"], archived: true },
		],
		outcome: null,
		made: 0,
	}),
	update: {
		RequestedChange: ($, { request, change }) => $.evolve({ outcome: pending(request) }).run(AskServer.make({ request, change })),
		CompletedServer: ($, { change }) => {
			const edit = (id: string, f: (t: Team) => Team) => $.evolve({ outcome: null, teams: (all) => all.map((t) => (t.id === id ? f(t) : t)) })
			switch (change._tag) {
				case "Create": {
					// the server checks names too: two people may make the same team at once
					const problem = teamProblem($.model.teams, change.name)
					if (problem !== undefined) return $.evolve({ outcome: refused("create", problem) })
					return $.evolve({ outcome: null, made: (n) => n + 1, teams: (all) => [...all, { id: `new-${$.model.made}`, name: change.name, members: [] }] })
				}
				case "Rename":
					return edit(change.team, (t) => ({ ...t, name: change.name }))
				case "Archive":
					return edit(change.team, (t) => ({ ...t, archived: change.archived }))
				case "Member":
					return edit(change.team, (t) => ({ ...t, members: change.member ? [...t.members, change.person] : t.members.filter((p) => p !== change.person) }))
			}
		},
	},
	view: (h, model) =>
		Teams(h, {
			key: "teams",
			props: { teams: model.teams, people, outcome: model.outcome, agentId: "teams-demo" },
			onEmit: {
				RequestedCreate: ({ name }) => Message.RequestedChange({ request: "create", change: { _tag: "Create", name } }),
				RequestedRename: ({ team, name }) => Message.RequestedChange({ request: team, change: { _tag: "Rename", team, name } }),
				RequestedArchive: ({ team, archived }) => Message.RequestedChange({ request: team, change: { _tag: "Archive", team, archived } }),
				RequestedMember: ({ team, person, member }) => Message.RequestedChange({ request: team, change: { _tag: "Member", team, person, member } }),
			},
		}),
})

export const example = { title: "Teams", description: "Make a team, rename one, choose who's in it, and archive or restore it." }
