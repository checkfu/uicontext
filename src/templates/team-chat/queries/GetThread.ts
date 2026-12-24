import { Query } from "effect/ui"
import { Schema } from "effect"
import { ConversationNotFound, MessagesTag, ThreadDetail } from "../domain/Chat.ts"
import { Chat } from "../services/Chat.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Reads } from "../../shared/Reload.ts"

/** A thread: the message that started it and its replies. */
export class GetThread extends Query.Service<GetThread>()("team-chat/GetThread", {
	args: { conversation: Schema.String, parent: Schema.String },
	success: ThreadDetail,
	error: Schema.Union([ConversationNotFound, Unreachable]),
	staleTime: "30 seconds",
	tags: [Reads, MessagesTag],
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => ({ conversation, parent }) => chat.thread(conversation, parent)))
}
