import { Command } from "effect/ui"
import { Schema } from "effect"
import { ChatRefused, MeTag, MessagesTag, WorkspaceTag } from "../domain/Chat.ts"
import { Chat } from "../services/Chat.ts"

/** A slash command that changes something: /topic, /invite, /remind, /dnd… What happened comes back as a sentence. */
export class RunSlash extends Command.Service<RunSlash>()("team-chat/RunSlash", {
	args: { conversation: Schema.String, command: Schema.String, rest: Schema.String, at: Schema.String },
	success: Schema.String,
	error: ChatRefused,
	invalidates: () => [WorkspaceTag, MessagesTag, MeTag],
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => (run) => chat.slash(run)))
}
