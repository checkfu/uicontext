import { Command } from "effect/ui"
import { Effect, Schema } from "effect"
import type { Rating } from "../../domain/Chat.ts"
import { ChatsTag } from "./domain/Chat.ts"
import { Chats } from "./services/Chats.ts"

// What a person changes about a chat, the same on every host: each host's command wraps these and
// reports the outcome in its own messages.

/** One change to a chat in the list: a new title, a pin, a project, or deleting it. */
export const ChatEdit = Schema.Struct({
	id: Schema.String,
	title: Schema.optional(Schema.String),
	pinned: Schema.optional(Schema.Boolean),
	project: Schema.optional(Schema.NullOr(Schema.String)),
	deleted: Schema.optional(Schema.Boolean),
})
export type ChatEdit = typeof ChatEdit.Type

/** Saves one edit. */
export const editChat = (chats: Chats["Service"], edit: ChatEdit) =>
	edit.deleted === true ? chats.remove(edit.id)
	: edit.title !== undefined ? chats.rename(edit.id, edit.title)
	: edit.pinned !== undefined ? chats.pin(edit.id, edit.pinned)
	: edit.project !== undefined ? chats.move(edit.id, edit.project)
	: Effect.void

/** Rates an answer, or says what was wrong with it when there are reasons or a comment. */
export const rateAnswer = (
	chats: Chats["Service"],
	o: { readonly conversation: string; readonly message: string; readonly rating: Rating | null; readonly reasons: ReadonlyArray<string>; readonly comment: string },
) => (o.reasons.length > 0 || o.comment !== "" ? chats.feedback(o.conversation, o.message, o.reasons, o.comment) : chats.rate(o.conversation, o.message, o.rating))

/** Brings a deleted chat back: a toast's Undo. */
export class RestoreChat extends Command.Service<RestoreChat>()("ai-chat/RestoreChat", {
	args: { id: Schema.String }, invalidates: () => [ChatsTag],
}) {
	static readonly layer = this.toLayer(Chats.useSync((chats) => ({ id }) => Effect.ignore(chats.restore(id))))
}
