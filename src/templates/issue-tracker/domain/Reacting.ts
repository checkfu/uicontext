import { Schema } from "effect"
import { type Comment, type CommentThread, type Reaction, toggleReaction } from "../../../domain/Comment.ts"

// The reader's reactions on their way to the service: they show at once, and fall away once the
// refetch has them (or the write failed).

export const Reacting = /* @__PURE__ */ Schema.Struct({ request: Schema.String, comment: Schema.String, emoji: Schema.String, on: Schema.Boolean })
export type Reacting = typeof Reacting.Type

/** `threads` with the reactions still on their way applied. */
export const withReacting = (threads: ReadonlyArray<CommentThread>, reacting: ReadonlyArray<Reacting>, me: string): ReadonlyArray<CommentThread> =>
	reacting.length === 0
		? threads
		: threads.map((t) => ({
			...t,
			comments: t.comments.map((c) => {
				const mine = reacting.filter((r) => r.comment === c.id)
				return mine.length === 0 ? c : { ...c, reactions: mine.reduce((all, r) => toggleReaction(all, r.emoji, r.on, me), c.reactions ?? []) }
			}),
		}))

/** A project update with the reactions on their way applied: to the update (`comment` is the update's id) and to its replies. */
export const updateWithReacting = <U extends { readonly id: string; readonly reactions?: ReadonlyArray<Reaction> | undefined; readonly comments?: ReadonlyArray<Comment> | undefined }>(update: U, reacting: ReadonlyArray<Reacting>, me: string): U => {
	const mine = reacting.filter((r) => r.comment === update.id)
	const [thread] = withReacting([{ id: update.id, comments: update.comments ?? [] }], reacting, me)
	return {
		...update,
		...(mine.length === 0 ? {} : { reactions: mine.reduce((all, r) => toggleReaction(all, r.emoji, r.on, me), update.reactions ?? []) }),
		...(update.comments === undefined ? {} : { comments: thread!.comments }),
	}
}
