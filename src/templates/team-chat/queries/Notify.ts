import { Command } from "effect/ui"
import { Schema } from "effect"
import { NotifyLevel } from "../../../Channel.core.ts"
import { MessagesTag } from "../domain/Chat.ts"
import { Chat } from "../services/Chat.ts"

/** What a conversation tells the reader about: every new message, mentions only, or nothing. */
export class SetNotify extends Command.Service<SetNotify>()("team-chat/SetNotify", {
	args: { conversation: Schema.String, level: NotifyLevel }, invalidates: () => [MessagesTag],
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => (notify) => chat.setNotify(notify)))
}

/** What a conversation pushes to the reader's devices; null follows its notify level. */
export class SetPush extends Command.Service<SetPush>()("team-chat/SetPush", {
	args: { conversation: Schema.String, level: Schema.NullOr(NotifyLevel) }, invalidates: () => [MessagesTag],
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => (push) => chat.setPush(push)))
}
