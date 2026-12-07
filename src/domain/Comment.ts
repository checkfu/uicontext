import { Schema } from "effect"
import { Message } from "./Message.ts"

// Comments and their reactions, with no host: each host draws them its own way.

export const Reaction = Schema.Struct({
	emoji: Schema.String,
	count: Schema.Number,
	/** the reader reacted with this one */
	mine: Schema.Boolean,
	/** who reacted, for the chip's tooltip: "Ada, Ben and Scout" */
	names: Schema.optional(Schema.Array(Schema.String)),
})
export type Reaction = typeof Reaction.Type

/** A comment is a Message (its actor, body, ISO time, and for an agent the person it acted for). */
export const Comment = Schema.Struct({
	...Message.fields,
	/** the reader wrote it: they may edit and delete it */
	mine: Schema.optional(Schema.Boolean),
	/** an agent is still writing it */
	streaming: Schema.optional(Schema.Boolean),
	/** emoji reactions, with counts and whether the reader reacted */
	reactions: Schema.optional(Schema.Array(Reaction)),
})
export type Comment = typeof Comment.Type

export const CommentThread = Schema.Struct({
	id: Schema.String,
	/** the text the discussion is about, quoted above it */
	quote: Schema.optional(Schema.String),
	resolved: Schema.optional(Schema.Boolean),
	comments: Schema.Array(Comment),
})
export type CommentThread = typeof CommentThread.Type
