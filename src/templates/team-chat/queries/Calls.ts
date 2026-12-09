import { Command } from "effect/ui"
import { Schema } from "effect"
import { ChatRefused, Device, MessagesTag, MeTag, WorkspaceTag } from "../domain/Chat.ts"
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

/** Calls the person in a DM: it rings until they pick up, decline or don't answer. */
export class CallPerson extends Command.Service<CallPerson>()("team-chat/CallPerson", {
	args: { conversation: Schema.String, video: Schema.Boolean, at: Schema.String }, error: ChatRefused, invalidates: () => [WorkspaceTag],
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => (call) => chat.callPerson(call)))
}

/** Picks up a call ringing for the reader, or declines it. */
export class AnswerRing extends Command.Service<AnswerRing>()("team-chat/AnswerRing", {
	args: { accept: Schema.Boolean, video: Schema.Boolean, at: Schema.String }, error: ChatRefused, invalidates: () => [WorkspaceTag, MeTag],
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => (answer) => chat.answerRing(answer)))
}

/** Stops calling before they pick up, or puts away a call that didn't connect. */
export class EndRing extends Command.Service<EndRing>()("team-chat/EndRing", { invalidates: () => [WorkspaceTag] }) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => () => chat.endRing))
}

/** Turns on the camera or shares the screen; refused, with what to do, when the device has it off. */
export class UseDevice extends Command.Service<UseDevice>()("team-chat/UseDevice", { args: { device: Device }, error: ChatRefused }) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => ({ device }) => chat.useDevice(device)))
}
