import { Command } from "effect/ui"
import { Schema } from "effect"
import { ChannelChange, ChatRefused, MessagesTag, SavedTag, WorkspaceTag } from "../domain/Chat.ts"
import { Chat } from "../services/Chat.ts"

/** Renames a channel and sets its topic and purpose, archives or unarchives it, or deletes it. */
export class ChangeChannel extends Command.Service<ChangeChannel>()("team-chat/ChangeChannel", {
	args: { conversation: Schema.String, change: ChannelChange },
	error: ChatRefused,
	invalidates: () => [WorkspaceTag, MessagesTag, SavedTag],
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => ({ conversation, change }) => chat.changeChannel(conversation, change)))
}
