import { Query } from "effect/ui"
import { Schema } from "effect"
import { ConversationDetail, ConversationNotFound, MessagesTag, WorkspaceTag } from "../domain/Chat.ts"
import { Chat } from "../services/Chat.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Reads } from "../../shared/Reload.ts"

/**
 * A conversation's newest `limit` messages (reaching back to what the reader last read so the "New"
 * line shows), what the reader last read, and their settings for it. With `around`, a message a link
 * led to: when it's far back, `limit` messages up to it and `after` past it.
 */
export class GetConversation extends Query.Service<GetConversation>()("team-chat/GetConversation", {
	args: { id: Schema.String, limit: Schema.Number, around: Schema.optional(Schema.String), after: Schema.optional(Schema.Number) },
	success: ConversationDetail,
	error: Schema.Union([ConversationNotFound, Unreachable]),
	staleTime: "30 seconds",
	tags: [Reads, MessagesTag, WorkspaceTag],
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => ({ id, limit, around, after }) => chat.conversation(id, limit, around, after)))
}
