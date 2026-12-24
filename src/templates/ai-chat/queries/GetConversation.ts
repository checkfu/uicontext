import { Query } from "effect/ui"
import { Schema } from "effect"
import { ChatNotFound, ChatsTag, Conversation } from "../domain/Chat.ts"
import { Chats } from "../services/Chats.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Reads } from "../../shared/Reload.ts"

/** One chat: every message and version, which versions show, its model and its shared link. */
export class GetConversation extends Query.Service<GetConversation>()("ai-chat/GetConversation", {
	args: { id: Schema.String },
	success: Conversation,
	error: Schema.Union([ChatNotFound, Unreachable]),
	staleTime: "30 seconds",
	tags: [Reads, ChatsTag],
}) {
	static readonly layer = this.toLayer(Chats.useSync((chats) => ({ id }) => chats.conversation(id)))
}
