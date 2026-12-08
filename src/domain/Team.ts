import { Schema } from "effect"

// Teams in a workspace, with no host: a name, the people in it, and whether it's archived. Archiving
// keeps a team's work and hides it from pickers; restoring brings it back. Owners and admins manage
// teams; `teamProblem` says why a name won't do.

export const Team = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	name: Schema.String,
	/** a short code shown beside the name: "ENG" */
	key: Schema.optional(Schema.String),
	/** the ids of the people in it */
	members: Schema.Array(Schema.String),
	archived: Schema.optional(Schema.Boolean),
})
export type Team = typeof Team.Type

/** Why a team can't have this name, or undefined when it can. Names are unique, ignoring case. */
export const teamProblem = (teams: ReadonlyArray<Team>, name: string, self?: string): string | undefined => {
	const trimmed = name.trim()
	if (trimmed === "") return "Name the team."
	if (trimmed.length > 60) return "Keep the name under 60 characters."
	const taken = teams.find((t) => t.id !== self && t.name.trim().toLocaleLowerCase() === trimmed.toLocaleLowerCase())
	return taken === undefined ? undefined : `There's already a team called ${taken.name}.`
}

/** Active teams first, in the order given; then archived ones. */
export const activeTeams = (teams: ReadonlyArray<Team>) => teams.filter((t) => t.archived !== true)
export const archivedTeams = (teams: ReadonlyArray<Team>) => teams.filter((t) => t.archived === true)
