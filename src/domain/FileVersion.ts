import { Schema } from "effect"

// A saved version of a file, with no host: VersionHistory draws a list of them.

export const FileVersion = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	/** null for an autosave */
	name: Schema.NullOr(Schema.String),
	/** a line about what changed */
	note: Schema.optional(Schema.String),
	author: Schema.String,
	/** ISO time */
	at: Schema.String,
})
export type FileVersion = typeof FileVersion.Type
