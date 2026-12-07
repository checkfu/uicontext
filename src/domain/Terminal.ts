import { Schema } from "effect"

// A command run in a terminal and what it printed, with no host.

export const TerminalEntry = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	/** what was run; leave out for output with no command (a banner, a log line) */
	command: Schema.optional(Schema.String),
	cwd: Schema.optional(Schema.String),
	/** in order; `error` marks standard error */
	output: Schema.Array(Schema.Struct({ text: Schema.String, error: Schema.optional(Schema.Boolean) })),
	/** null while it runs */
	exitCode: Schema.optional(Schema.NullOr(Schema.Number)),
})
export type TerminalEntry = typeof TerminalEntry.Type
