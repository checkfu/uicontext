import { Schema } from "effect"

// What an agent remembers, with no host: each entry, and what a person may do to it.

export const MemoryEntry = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	text: Schema.String,
	/** An opaque application revision for the displayed text. */
	revision: Schema.optional(Schema.String),
	state: Schema.Literals(["remembered", "proposed"]),
	/** where it came from: the chat, page or thread */
	source: Schema.optional(Schema.Struct({ label: Schema.String, href: Schema.optional(Schema.String) })),
	/** ISO 8601 */
	savedAt: Schema.optional(Schema.String),
	/** "Taught by Grace", "Saved in #sales" */
	author: Schema.optional(Schema.String),
	/** heading it sits under: "Channel notes", "Workspace notes" */
	group: Schema.optional(Schema.String),
	/** why this entry can't be changed here: "Workspace notes are read-only in a private channel" */
	readOnly: Schema.optional(Schema.String),
	error: Schema.optional(Schema.String),
})
export type MemoryEntry = typeof MemoryEntry.Type

export const MemoryAction = /* @__PURE__ */ Schema.Literals(["correct", "forget", "approve", "reset", "import"])
export type MemoryAction = typeof MemoryAction.Type

export const MemoryResetScope = /* @__PURE__ */ Schema.Struct({
	/** The authoritative number of remembered entries affected by reset, across pages. */
	count: Schema.optional(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))),
	/** What the last confirmation says will be removed, for the person and the agent. */
	description: Schema.optional(Schema.NonEmptyString),
})
export type MemoryResetScope = typeof MemoryResetScope.Type
