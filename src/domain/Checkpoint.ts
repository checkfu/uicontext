import { Schema } from "effect"

// A checkpoint: the files of an agent's worktree as they stood when one of its turns ended, so a
// person can put them back or start again from there. The first one is where the work began.

export const Checkpoint = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	/** what was asked in the turn that made it; leave out for where the work began */
	prompt: Schema.optional(Schema.String),
	/** the turn that made it, counting from 1; 0 for where the work began */
	turn: Schema.Number,
	/** when it was made, as an ISO time */
	at: Schema.optional(Schema.String),
	/** files that differ from the base here */
	files: Schema.Number,
})
export type Checkpoint = typeof Checkpoint.Type

/** Newest first: people are usually after something recent. */
export const newestFirst = (checkpoints: ReadonlyArray<Checkpoint>): ReadonlyArray<Checkpoint> =>
	[...checkpoints].sort((a, b) => b.turn - a.turn)
