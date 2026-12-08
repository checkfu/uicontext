import { Component, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { Actor } from "./domain/Actor.ts"
import { Outcome, pendingOf } from "./domain/Outcome.ts"
import { activeTeams, Team, teamProblem } from "./domain/Team.ts"
import { localeSource } from "./locale/key.ts"
import { themeSource } from "./theme/key.ts"

// The teams list's core: create a team, rename it, archive or restore it, and choose who's in it.
// Every change is a request; the app saves it and passes the new teams back. The browser draws it
// in ./Teams.ts, a phone in ./native/Teams.ts.

export { Team } from "./domain/Team.ts"

export const TeamsProps = /* @__PURE__ */ Schema.Struct({
	/** null while loading */
	teams: Schema.NullOr(Schema.Array(Team)),
	/** everyone who may join a team */
	people: Schema.Array(Actor),
	/** why the viewer can't change teams: "Only owners and admins manage teams." */
	readOnly: Schema.optional(Schema.String),
	/**
	 * the app's answer to the last request: its id is "create" for `RequestedCreate`, and the team's
	 * id for the rest. Pending marks that row busy; a refusal shows its reason.
	 */
	outcome: Schema.optional(Schema.NullOr(Outcome)),
	/** the id agents know this list by; `teams` by default */
	agentId: Schema.optional(Schema.String),
})
export type TeamsProps = typeof TeamsProps.Type

export const TeamsModel = /* @__PURE__ */ Schema.Struct({
	/** the new team's name while it's being named; null when the form is closed */
	draft: Schema.NullOr(Schema.String),
	/** the team being renamed, and the name so far */
	renaming: Schema.NullOr(Schema.Struct({ team: Schema.String, name: Schema.String })),
	/** the team whose members are open */
	open: Schema.NullOr(Schema.String),
	/** archived teams are listed */
	archived: Schema.Boolean,
})
export type TeamsModel = typeof TeamsModel.Type

export const TeamsMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	ClickedNew: {},
	UpdatedDraft: { name: Schema.String },
	SubmittedDraft: {},
	CanceledDraft: {},
	ClickedRename: { team: Schema.String },
	UpdatedRename: { name: Schema.String },
	SubmittedRename: {},
	CanceledRename: {},
	ClickedArchive: { team: Schema.String },
	ClickedRestore: { team: Schema.String },
	ToggledMembers: { team: Schema.String },
	ToggledMember: { team: Schema.String, person: Schema.String, member: Schema.Boolean },
	ToggledArchived: {},
})
export type TeamsMessage = typeof TeamsMessage.Type

export const TeamsEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** make a team with this name */
	RequestedCreate: { name: Schema.String },
	/** give a team a new name */
	RequestedRename: { team: Schema.String, name: Schema.String },
	/** archive a team, or restore it with `archived: false` */
	RequestedArchive: { team: Schema.String, archived: Schema.Boolean },
	/** add someone to a team, or take them off with `member: false` */
	RequestedMember: { team: Schema.String, person: Schema.String, member: Schema.Boolean },
})

export const teamOf = (props: TeamsProps, id: string) => props.teams?.find((t) => t.id === id)

/** Why the viewer can't change this team now, or undefined when they can. */
export const changeProblem = (props: TeamsProps, id: string) => {
	if (props.readOnly !== undefined) return props.readOnly
	return teamOf(props, id) === undefined ? `There's no team ${id}.` : undefined
}

/** Why this name won't do for a new team (or for `team`, renamed), or undefined when it will. */
export const nameProblem = (props: TeamsProps, name: string, team?: string) => teamProblem(props.teams ?? [], name, team)

/** Why `person` can't join or leave `team`, or undefined when they can. */
export const memberProblem = (props: TeamsProps, team: string, person: string) => {
	const problem = changeProblem(props, team)
	if (problem !== undefined) return problem
	const found = teamOf(props, team)!
	if (found.archived === true) return `${found.name} is archived. Restore it first.`
	return props.people.some((p) => p.id === person) ? undefined : `There's no one with id ${person}.`
}

const busy = (props: TeamsProps, id: string) => pendingOf(props.outcome) === id

const TeamsDefinition = /* @__PURE__ */ Component.define({
	name: "Teams",
	props: TeamsProps,
	model: TeamsModel,
	message: TeamsMessage,
	events: TeamsEvents,
	reads: { locale: localeSource, theme: themeSource },
	restore: (model) => ({ ...model, renaming: null }),
})

/** The teams list with no view: `Html.component(TeamsLogic)` and `Native.component(TeamsLogic)` draw it. */
export const TeamsLogic = /* @__PURE__ */ TeamsDefinition.logic({
	init: () => ({ draft: null, renaming: null, open: null, archived: false }),
	update: {
		ClickedNew: ($) => ($.props.readOnly === undefined ? $.evolve({ draft: $.model.draft ?? "", renaming: null }) : $.model),
		UpdatedDraft: ($, { name }) => $.evolve({ draft: name }),
		SubmittedDraft: ($) => {
			const name = ($.model.draft ?? "").trim()
			return $.props.readOnly !== undefined || nameProblem($.props, name) !== undefined || busy($.props, "create")
				? $.model
				: $.evolve({ draft: null }).emit(TeamsEvents.RequestedCreate({ name }))
		},
		CanceledDraft: ($) => $.evolve({ draft: null }),
		ClickedRename: ($, { team }) => {
			const found = teamOf($.props, team)
			return found === undefined || changeProblem($.props, team) !== undefined ? $.model : $.evolve({ renaming: { team, name: found.name }, draft: null })
		},
		UpdatedRename: ($, { name }) => ($.model.renaming === null ? $.model : $.evolve({ renaming: { team: $.model.renaming.team, name } })),
		SubmittedRename: ($) => {
			const renaming = $.model.renaming
			if (renaming === null) return $.model
			const name = renaming.name.trim()
			// the same name, or an empty one, closes the field and keeps the team as it was
			if (name === "" || name === teamOf($.props, renaming.team)?.name) return $.evolve({ renaming: null })
			return changeProblem($.props, renaming.team) !== undefined || nameProblem($.props, name, renaming.team) !== undefined
				? $.model
				: $.evolve({ renaming: null }).emit(TeamsEvents.RequestedRename({ team: renaming.team, name }))
		},
		CanceledRename: ($) => $.evolve({ renaming: null }),
		ClickedArchive: ($, { team }) =>
			changeProblem($.props, team) === undefined && teamOf($.props, team)?.archived !== true && !busy($.props, team)
				? $.evolve({ open: (o) => (o === team ? null : o) }).emit(TeamsEvents.RequestedArchive({ team, archived: true }))
				: $.model,
		ClickedRestore: ($, { team }) =>
			changeProblem($.props, team) === undefined && teamOf($.props, team)?.archived === true && !busy($.props, team)
				? $.emit(TeamsEvents.RequestedArchive({ team, archived: false }))
				: $.model,
		ToggledMembers: ($, { team }) => $.evolve({ open: (o) => (o === team ? null : team) }),
		ToggledMember: ($, { team, person, member }) =>
			memberProblem($.props, team, person) === undefined && teamOf($.props, team)?.members.includes(person) !== member && !busy($.props, team)
				? $.emit(TeamsEvents.RequestedMember({ team, person, member }))
				: $.model,
		ToggledArchived: ($) => $.evolve({ archived: (a) => !a }),
	},
})

/** The draft's problem, once there's something to judge: an empty draft says nothing yet. */
export const draftProblem = (props: TeamsProps, model: TeamsModel) =>
	model.draft === null || model.draft.trim() === "" ? undefined : nameProblem(props, model.draft)

export const renameProblem = (props: TeamsProps, model: TeamsModel) =>
	model.renaming === null || model.renaming.name.trim() === "" ? undefined : nameProblem(props, model.renaming.name, model.renaming.team)

/** The people in a team, in the order `people` gives. */
export const membersOf = (props: TeamsProps, team: Team) => props.people.filter((p) => team.members.includes(p.id))

export { activeTeams }
