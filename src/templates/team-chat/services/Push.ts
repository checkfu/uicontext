import { Context, Effect, Layer, PubSub, Ref, Stream } from "effect"
import { sampleClock } from "../../shared/clock.ts"
import { roundTrip } from "../../shared/sample.ts"
import { type ChatEvent, ChatRefused } from "../domain/Chat.ts"
import { type DevicePush, type OtherDevice, type OtherDevices, type Push, type PushPermission, pushFor, type PushWhat } from "../domain/Notifications.ts"
import { Chat, ChatLive } from "./Chat.ts"

// Push to this device. A backend keeps each device's subscription and sends it what notifies the
// reader; the sample keeps this one device, listens to the chat's events and turns each new message
// that should push into a push, with the same rules a server would use (domain/Notifications.ts).
// The system's permission comes from the host: the browser's own prompt on the web, the sample's
// answer on a phone preview.

export class Pushes extends Context.Service<Pushes, {
	readonly device: Effect.Effect<DevicePush>
	/** the system answered the permission prompt: granted turns pushes on here */
	readonly answer: (permission: PushPermission) => Effect.Effect<DevicePush>
	/** the reader put the prompt off: it stops asking on its own */
	readonly snooze: Effect.Effect<DevicePush>
	/** what this device is told about; turning it on needs the system's permission first */
	readonly set: (change: { readonly on?: boolean | undefined; readonly what?: PushWhat | undefined; readonly preview?: boolean | undefined }) => Effect.Effect<DevicePush, ChatRefused>
	/** a push in a few seconds, to see what one looks like */
	readonly test: Effect.Effect<void, ChatRefused>
	/** what arrives on this device, as it arrives */
	readonly pushes: Stream.Stream<Push>
	/** the reader's other devices, most recently used first */
	readonly others: Effect.Effect<OtherDevices>
	/** pushes on or off for another device */
	readonly setOther: (change: { readonly id: string; readonly on: boolean }) => Effect.Effect<OtherDevice, ChatRefused>
	/** stop pushing to a device for good, until it signs in again */
	readonly forget: (id: string) => Effect.Effect<void, ChatRefused>
}>()("team-chat/Pushes") {
	static readonly sample = (name: string, permission: PushPermission = "default") => Layer.effect(Pushes, Effect.gen(function* () {
		const chat = yield* Chat
		const state = yield* Ref.make<DevicePush>({ name, permission, on: permission === "granted", what: "direct", preview: true, snoozed: false })
		const tests = yield* PubSub.unbounded<Push>()
		// the sample's other devices: a phone, a laptop browser and a tablet that's gone quiet
		const start = yield* sampleClock
		const ago = (hours: number) => new Date(start - hours * 3_600_000).toISOString()
		const others = yield* Ref.make<ReadonlyArray<OtherDevice>>([
			name === "This phone"
				? { id: "dev-laptop", name: "Work laptop", kind: "browser", on: true, lastActive: ago(1) }
				: { id: "dev-phone", name: "Phone", kind: "phone", on: true, lastActive: ago(0.2) },
			{ id: "dev-desktop", name: "Home desktop", kind: "desktop", on: false, lastActive: ago(30) },
			{ id: "dev-tablet", name: "Tablet", kind: "tablet", on: true, lastActive: ago(24 * 40) },
		])
		const iso = Effect.map(sampleClock, (ms) => new Date(ms).toISOString())

		const fromMessage = (conversation: string, message: string, parent: string | null) => Effect.gen(function* () {
			const device = yield* Ref.get(state)
			if (device.permission !== "granted" || !device.on) return null
			const me = yield* chat.me
			const detail = yield* chat.conversation(conversation, 30)
			const thread = parent === null ? null : yield* chat.thread(conversation, parent)
			const found = thread === null ? detail.messages.find((m) => m.id === message) : thread.replies.find((m) => m.id === message)
			if (found === undefined) return null
			return pushFor({
				device, prefs: me.prefs, me: { name: me.person.name, timeZone: me.person.timeZone }, pausedUntil: me.pausedUntil,
				conversation: { ...detail.conversation, notify: detail.notify, muted: detail.muted, push: detail.push },
				message: { id: found.id, author: found.actor.name, body: found.body },
				parent, following: thread?.following ?? false, now: yield* iso,
			})
		}).pipe(Effect.orElseSucceed((): Push | null => null))

		const fromChat = chat.events.pipe(
			Stream.filter((event): event is Extract<ChatEvent, { readonly _tag: "Posted" }> => event._tag === "Posted"),
			Stream.mapEffect((event) => fromMessage(event.conversation, event.message, event.parent)),
			Stream.filter((push): push is Push => push !== null),
		)

		return {
			device: Ref.get(state),
			answer: (answer) => Ref.updateAndGet(state, (d) => ({ ...d, permission: answer, on: answer === "granted" })).pipe(roundTrip),
			snooze: Ref.updateAndGet(state, (d) => ({ ...d, snoozed: true })),
			set: (change) => Effect.gen(function* () {
				const device = yield* Ref.get(state)
				if (change.on === true && device.permission !== "granted") {
					return yield* Effect.fail(new ChatRefused({ reason: device.permission === "denied" ? "Notifications are blocked for this device. Allow them in the system’s settings first." : "This device can’t show notifications." }))
				}
				return yield* Ref.updateAndGet(state, (d) => ({ ...d, on: change.on ?? d.on, what: change.what ?? d.what, preview: change.preview ?? d.preview }))
			}).pipe(roundTrip),
			test: Effect.gen(function* () {
				const device = yield* Ref.get(state)
				if (device.permission !== "granted" || !device.on) return yield* Effect.fail(new ChatRefused({ reason: "Turn on notifications for this device first." }))
				yield* Effect.forkDetach(Effect.gen(function* () {
					yield* Effect.sleep("3 seconds")
					const at = yield* iso
					yield* PubSub.publish(tests, { id: `push-test-${at}`, conversation: null, parent: null, message: null, title: "Notifications work", body: device.preview ? "This is what a new message looks like on this device." : "New message", at })
				}))
			}).pipe(roundTrip),
			pushes: Stream.merge(fromChat, Stream.fromPubSub(tests)),
			others: Effect.gen(function* () {
				const devices = yield* Ref.get(others)
				return { now: yield* iso, devices: devices.toSorted((a, b) => Date.parse(b.lastActive) - Date.parse(a.lastActive)) }
			}).pipe(roundTrip),
			setOther: ({ id, on }) => Effect.gen(function* () {
				const found = (yield* Ref.get(others)).find((d) => d.id === id)
				if (found === undefined) return yield* Effect.fail(new ChatRefused({ reason: "That device is gone." }))
				const next = { ...found, on }
				yield* Ref.update(others, (list) => list.map((d) => (d.id === id ? next : d)))
				return next
			}).pipe(roundTrip),
			forget: (id) => Effect.gen(function* () {
				if (!(yield* Ref.get(others)).some((d) => d.id === id)) return yield* Effect.fail(new ChatRefused({ reason: "That device is gone." }))
				yield* Ref.update(others, (list) => list.filter((d) => d.id !== id))
			}).pipe(roundTrip),
		}
	}))
}

export const PushesLive = (name: string, permission?: PushPermission) => Pushes.sample(name, permission).pipe(Layer.provide(ChatLive))
