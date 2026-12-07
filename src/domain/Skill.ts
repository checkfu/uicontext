import { Schema } from "effect"
import { Notice } from "./Notice.ts"

// A reusable skill as data, with no host: what it is, where it came from, and what a person may do.

export const Skill = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	name: Schema.String,
	description: Schema.String,
	/** the instructions themselves, shown when expanded and in the editor */
	body: Schema.optional(Schema.String),
	/** its own page */
	href: Schema.optional(Schema.String),
	/** "Saved by the client", "From acme/web" */
	origin: Schema.optional(Schema.String),
	version: Schema.optional(Schema.String),
	/** shared with others; undefined hides publishing */
	published: Schema.optional(Schema.Boolean),
	/** published, with edits not yet synced to the shared copy */
	unsynced: Schema.optional(Schema.Boolean),
	/** an agent wrote it and it waits for accept or decline */
	draft: Schema.optional(Schema.Boolean),
	/** on for this agent; undefined hides the switch */
	enabled: Schema.optional(Schema.Boolean),
	isDefault: Schema.optional(Schema.Boolean),
	/** why it can't be changed here, with where it changes */
	readOnly: Schema.optional(Notice),
	/** "Used in 3 runs this week" */
	usage: Schema.optional(Schema.String),
	error: Schema.optional(Schema.String),
})
export type Skill = typeof Skill.Type

export const SkillAction = /* @__PURE__ */ Schema.Literals(["create", "edit", "delete", "publish", "sync", "enable", "default", "accept", "import"])
export type SkillAction = typeof SkillAction.Type

/** Whether a skill matches the search, by its name, description or origin, ignoring case. */
export const skillMatches = (skill: Skill, query: string) => {
	const q = query.trim().toLowerCase()
	if (q === "") return true
	return [skill.name, skill.description, skill.origin].some((v) => v !== undefined && v.toLowerCase().includes(q))
}

/** The request id of `action` on one skill, as the library's `outcome` names it: "delete:notes". */
export const skillRequest = (action: string, skill: string) => `${action}:${skill}`
