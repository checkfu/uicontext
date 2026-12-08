import { Command } from "effect/ui"
import { Schema } from "effect"
import { ChatRefused, MessagesTag, MeTag, WorkspaceTag } from "../domain/Chat.ts"
import { Chat } from "../services/Chat.ts"

/** Starts a huddle in a conversation, or joins the one going on. */
export class JoinCall extends Command.Service<JoinCall>()("team-chat/JoinCall", {
	args: { conversation: Schema.String, at: Schema.String }, invalidates: () => [WorkspaceTag, MeTag, MessagesTag],
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => ({ conversation, at }) => chat.joinCall(conversation, at)))
}

export class LeaveCall extends Command.Service<LeaveCall>()("team-chat/LeaveCall", { invalidates: () => [WorkspaceTag, MeTag] }) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => () => chat.leaveCall))
}

/** Asks people into the huddle; they ring until they join. */
export class InviteToCall extends Command.Service<InviteToCall>()("team-chat/InviteToCall", {
	args: { people: Schema.Array(Schema.String) }, error: ChatRefused, invalidates: () => [WorkspaceTag],
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => ({ people }) => chat.inviteToCall(people)))
}
