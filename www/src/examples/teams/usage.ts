import { UiSchema } from "effect/ui"
import type { Html } from "effect/ui/html"
import { Schema } from "effect"
import type { Actor } from "../../../../src/domain/Actor.ts"
import type { Team } from "../../../../src/domain/Team.ts"
import { Teams } from "../../../../src/Teams.ts"

const Message = UiSchema.TaggedEnum({
	RequestedTeamChange: { team: Schema.String, change: Schema.String },
})

export const TeamSettings = (h: Html.H<typeof Message.Type>, teams: ReadonlyArray<Team> | null, people: ReadonlyArray<Actor>, admin: boolean) =>
	Teams(h, {
		key: "teams",
		props: { teams, people, ...(admin ? {} : { readOnly: "Only owners and admins manage teams." }) },
		onEmit: {
			// save each change, then pass the new teams back
			RequestedCreate: ({ name }) => Message.RequestedTeamChange({ team: "new", change: `create ${name}` }),
			RequestedRename: ({ team, name }) => Message.RequestedTeamChange({ team, change: `rename ${name}` }),
			RequestedArchive: ({ team, archived }) => Message.RequestedTeamChange({ team, change: archived ? "archive" : "restore" }),
			RequestedMember: ({ team, person, member }) => Message.RequestedTeamChange({ team, change: `${member ? "add" : "remove"} ${person}` }),
		},
	})
