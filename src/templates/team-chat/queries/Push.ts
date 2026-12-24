import { Command, Query } from "effect/ui"
import { Effect, Schema, Stream } from "effect"
import { ChatRefused } from "../domain/Chat.ts"
import { DevicePush, OtherDevice, OtherDevices, PushPermission, PushWhat } from "../domain/Notifications.ts"
import { Pushes } from "../services/Push.ts"
import { Reads } from "../../shared/Reload.ts"

export const PushTag = Query.Tag("team-chat/push")

/** This device: the system's permission and what it's told about. */
export class GetDevicePush extends Query.Service<GetDevicePush>()("team-chat/GetDevicePush", {
	success: DevicePush,
	staleTime: "5 minutes",
	tags: [Reads, PushTag],
}) {
	static readonly layer = this.toLayer(Pushes.useSync((p) => () => p.device))
}

/** The system answered the permission prompt. */
export class AnswerPush extends Command.Service<AnswerPush>()("team-chat/AnswerPush", {
	args: { permission: PushPermission },
	success: DevicePush,
	invalidates: () => [PushTag],
}) {
	static readonly layer = this.toLayer(Pushes.useSync((p) => ({ permission }) => p.answer(permission)))
}

/** The reader put the prompt off. */
export class SnoozePush extends Command.Service<SnoozePush>()("team-chat/SnoozePush", { invalidates: () => [PushTag] }) {
	static readonly layer = this.toLayer(Pushes.useSync((p) => () => Effect.asVoid(p.snooze)))
}

/** Pushes on or off for this device, what they cover, and whether they show the message. */
export class SetPush extends Command.Service<SetPush>()("team-chat/SetPush", {
	args: { on: Schema.optional(Schema.Boolean), what: Schema.optional(PushWhat), preview: Schema.optional(Schema.Boolean) },
	success: DevicePush,
	error: ChatRefused,
	invalidates: () => [PushTag],
}) {
	static readonly layer = this.toLayer(Pushes.useSync((p) => (change) => p.set(change)))
}

/** A push in a few seconds, to see what one looks like here. */
export class TestPush extends Command.Service<TestPush>()("team-chat/TestPush", { error: ChatRefused }) {
	static readonly layer = this.toLayer(Pushes.useSync((p) => () => p.test))
}

/** What arrives on this device, as it arrives. */
export const devicePushes = Stream.unwrap(Effect.map(Effect.service(Pushes), (p) => p.pushes))

/** The reader's other devices and whether each gets pushes. */
export class GetOtherDevices extends Query.Service<GetOtherDevices>()("team-chat/GetOtherDevices", {
	success: OtherDevices,
	staleTime: "1 minute",
	tags: [Reads, PushTag],
}) {
	static readonly layer = this.toLayer(Pushes.useSync((p) => () => p.others))
}

/** Pushes on or off for another device. */
export class SetOtherPush extends Command.Service<SetOtherPush>()("team-chat/SetOtherPush", {
	args: { id: Schema.String, on: Schema.Boolean },
	success: OtherDevice,
	error: ChatRefused,
	invalidates: () => [PushTag],
}) {
	static readonly layer = this.toLayer(Pushes.useSync((p) => (change) => p.setOther(change)))
}

/** Stops pushing to a device until it signs in again. */
export class ForgetDevice extends Command.Service<ForgetDevice>()("team-chat/ForgetDevice", {
	args: { id: Schema.String },
	error: ChatRefused,
	invalidates: () => [PushTag],
}) {
	static readonly layer = this.toLayer(Pushes.useSync((p) => ({ id }) => p.forget(id)))
}
