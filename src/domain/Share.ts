import { Schema } from "effect"

// Who has which role on an object, with no host: each host draws the sharing view its own way.

export const RoleOption = /* @__PURE__ */ Schema.Struct({
	value: Schema.String,
	label: Schema.String,
	/** what it allows, said under the choice */
	description: Schema.optional(Schema.String),
})
export type RoleOption = typeof RoleOption.Type

export const ShareEntry = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	name: Schema.String,
	/** an email, a member count, "Agent" */
	detail: Schema.optional(Schema.String),
	kind: Schema.Literals(["person", "group", "agent", "domain", "link"]),
	role: Schema.String,
	/** where the access comes from, when not given here: "From the Design team", "Inherited from Projects" */
	source: Schema.optional(Schema.String),
	/** why this row can't change: "Owner", "Change it on the parent page" */
	lockedReason: Schema.optional(Schema.String),
	/** the person looking: shown as "(you)" */
	you: Schema.optional(Schema.Boolean),
})
export type ShareEntry = typeof ShareEntry.Type
