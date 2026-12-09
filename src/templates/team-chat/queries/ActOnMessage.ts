import { Command } from "effect/ui"
import { Schema } from "effect"
import { MessagesTag } from "../domain/Chat.ts"
import { Chat } from "../services/Chat.ts"

/** Presses a button on a message or its app card: vote, retry a deploy, remove a link preview. */
export class ActOnCard extends Command.Service<ActOnCard>()("team-chat/ActOnCard", {
	args: { message: Schema.String, action: Schema.String, at: Schema.String }, invalidates: () => [MessagesTag],
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => (act) => chat.act(act)))
}
