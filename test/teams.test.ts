import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Locator, Play, TestHost } from "effect/ui/testing"
import { Effect, Schema } from "effect"
import { describe, expect, it } from "vitest"
import type { Actor } from "../src/domain/Actor.ts"
import { teamProblem } from "../src/domain/Team.ts"
import { Teams as NativeTeams } from "../src/native/Teams.ts"
import { Teams, type TeamsProps } from "../src/Teams.ts"
import { run } from "./kit-harness.ts"
import { run as runNative } from "./hosts/native.ts"

// Teams: make, rename, archive and restore a team, and choose who's in it, every change a request;
// read-only with the reason for anyone who can't.

const people: ReadonlyArray<Actor> = [
	{ id: "ana", name: "Ana Lima", kind: "person" },
	{ id: "bo", name: "Bo Chen", kind: "person" },
]
const base: TeamsProps = {
	teams: [
		{ id: "web", name: "Web", key: "WEB", members: ["ana"] },
		{ id: "growth", name: "Growth", members: [], archived: true },
	],
	people,
}

const HostMessage = UiSchema.TaggedEnum({ Heard: { event: Schema.String } })
const Host = Html.component({
	name: "Host",
	props: Schema.Struct({ readOnly: Schema.optional(Schema.String) }),
	model: Schema.Struct({ heard: Schema.Array(Schema.String) }),
	message: HostMessage,
}).make({
	init: () => ({ heard: [] }),
	update: { Heard: ($, { event }) => $.evolve({ heard: (h) => [...h, event] }) },
	view: (h, model) =>
		h.div.children(
			Teams(h, {
				key: "teams",
				props: { ...base, ...(h.props.readOnly === undefined ? {} : { readOnly: h.props.readOnly }) },
				onEmit: {
					RequestedCreate: ({ name }) => HostMessage.Heard({ event: `create:${name}` }),
					RequestedRename: ({ team, name }) => HostMessage.Heard({ event: `rename:${team}:${name}` }),
					RequestedArchive: ({ team, archived }) => HostMessage.Heard({ event: `archive:${team}:${archived}` }),
					RequestedMember: ({ team, person, member }) => HostMessage.Heard({ event: `member:${team}:${person}:${member}` }),
				},
			}),
			h.output.children(model.heard.join(" ")),
		),
})
const heard = (root: TestHost.TestRoot<any, any, any, any>) => Locator.textOf(root.get(Locator.tag("output")))

describe("teams", () => {
	it("refuses an empty, long or taken name, ignoring case", () => {
		expect(teamProblem(base.teams!, " ")).toBe("Name the team.")
		expect(teamProblem(base.teams!, "web")).toBe("There's already a team called Web.")
		expect(teamProblem(base.teams!, "Web", "web")).toBeUndefined()
		expect(teamProblem(base.teams!, "x".repeat(61))).toBe("Keep the name under 60 characters.")
	})

	it("makes, renames, archives and restores a team, and adds someone to it", () =>
		run(Effect.gen(function* () {
			const root = yield* TestHost.mount(Host, {})
			yield* TestHost.settle
			Locator.fire(root.get(Locator.text("New team")), "click", {})
			yield* TestHost.settle
			Locator.fire(root.get(Locator.attr("aria-label", "New team's name")), "input", { value: "web" })
			yield* TestHost.settle
			expect(root.text()).toContain("There's already a team called Web.")
			Locator.fire(root.get(Locator.attr("aria-label", "New team's name")), "input", { value: "Design" })
			Locator.fire(root.get(Locator.tag("form")), "submit", {})
			yield* TestHost.settle
			Locator.fire(root.get(Locator.attr("aria-label", "Manage Web")), "click", {})
			yield* TestHost.settle
			Locator.fire(root.all(Locator.attr("role", "checkbox"))[1]!, "click", {})
			Locator.fire(root.get(Locator.attr("aria-label", "Rename Web")), "click", {})
			yield* TestHost.settle
			Locator.fire(root.get(Locator.and(Locator.attr("aria-label", "Rename Web"), Locator.tag("input"))), "input", { value: "Web app" })
			Locator.fire(root.get(Locator.tag("form")), "submit", {})
			yield* TestHost.settle
			Locator.fire(root.get(Locator.attr("aria-label", "Archive Web")), "click", {})
			Locator.fire(root.get(Locator.text("Archived (1)")), "click", {})
			yield* TestHost.settle
			Locator.fire(root.get(Locator.attr("aria-label", "Restore Growth")), "click", {})
			yield* TestHost.settle
			expect(heard(root)).toBe("create:Design member:web:bo:true rename:web:Web app archive:web:true archive:growth:false")
		})))

	it("shows the teams read-only, with the reason, for someone who can't change them", () =>
		run(Effect.gen(function* () {
			const root = yield* TestHost.mount(Host, { readOnly: "Only owners and admins manage teams." })
			yield* TestHost.settle
			expect(root.text()).toContain("Only owners and admins manage teams.")
			expect(root.all(Locator.text("New team"))).toHaveLength(0)
			expect(root.all(Locator.attr("aria-label", "Archive Web"))).toHaveLength(0)
		})))

	it("on a phone, opens a team to its people and asks to add one", () =>
		runNative(Effect.gen(function* () {
			const play = yield* Play.make(NativeTeams, base)
			yield* play.fire(Locator.testId("team-row-web"), "press", { x: 0, y: 0 })
			yield* play.fire(Locator.testId("member-web-bo"), "press", { x: 0, y: 0 })
			expect(play.root.emitted.map((e: { readonly _tag: string }) => e._tag)).toEqual(["RequestedMember"])
		})))
})
