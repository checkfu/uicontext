import { Command } from "effect/ui"
import { Schema } from "effect"
import { MessagesTag } from "../domain/Chat.ts"
import { Chat } from "../services/Chat.ts"

/** Reads a conversation in English, or as written. */
export class TranslateConversation extends Command.Service<TranslateConversation>()("team-chat/TranslateConversation", {
	args: { conversation: Schema.String, on: Schema.Boolean }, invalidates: () => [MessagesTag],
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => (translate) => chat.translate(translate)))
}
