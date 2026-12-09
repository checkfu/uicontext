import { Effect, Fiber, Layer, Stream } from "effect"
import { TestClock } from "effect/testing"
import { Component } from "effect/ui"
import { Story } from "effect/ui/testing"
import { describe, expect, it } from "vitest"
import { SampleLatency } from "../../src/templates/shared/sample.ts"
import { type DevicePush, pushFor, pushSentence, shouldAskPush } from "../../src/templates/team-chat/domain/Notifications.ts"
import { ShowNotice } from "../../src/Notifications.ts"
import { OtherDevicesLogic, OtherDevicesMessage, PushEvents, PushLogic, PushMessage, SampleAnswer, WaitPush } from "../../src/templates/team-chat/push.ts"
import { AnswerPush, ForgetDevice, SetOtherPush, SetPush } from "../../src/templates/team-chat/queries/Push.ts"
import { Chat } from "../../src/templates/team-chat/services/Chat.ts"
import { Pushes } from "../../src/templates/team-chat/services/Push.ts"

// Push to this device: a message pushes when it would notify and nothing holds it back, the prompt
// asks once, and a push about the conversation the reader is looking at doesn't banner.

const on: DevicePush = { name: "Test", permission: "granted", on: true, what: "direct", preview: true, snoozed: false }
const base = {
	device: on,
	prefs: { keywords: ["launch"], quiet: { on: false, from: "22:00", to: "08:00" }, badge: true },
	me: { name: "Maya Chen" },
	pausedUntil: null,
	conversation: { id: "design-crit", name: "design-crit", kind: "public", notify: "all", muted: false },
	message: { id: "m1", author: "Ben Ortiz", body: "Lunch?" },
	parent: null,
	following: false,
	now: "2026-12-09T15:00:00.000Z",
}

describe("team chat: push to this device", () => {
	it("pushes DMs, mentions and keywords, and holds back what the reader asked it to", () => {
		expect(pushFor(base)).toBeNull()
		expect(pushFor({ ...base, device: { ...on, what: "all" } })).toMatchObject({ title: "Ben Ortiz in #design-crit", body: "Lunch?" })
		expect(pushFor({ ...base, message: { ...base.message, body: "@Maya Chen can you look?" } })?.title).toBe("Ben Ortiz in #design-crit")
		expect(pushFor({ ...base, message: { ...base.message, body: "The launch moved" } })).not.toBeNull()
		expect(pushFor({ ...base, conversation: { ...base.conversation, id: "dm-ben", name: "Ben Ortiz", kind: "dm" } })?.title).toBe("Ben Ortiz")
		const dm = { ...base, conversation: { ...base.conversation, kind: "dm" } }
		expect(pushFor({ ...dm, conversation: { ...dm.conversation, muted: true } })).toBeNull()
		expect(pushFor({ ...dm, pausedUntil: "2026-12-09T16:00:00.000Z" })).toBeNull()
		expect(pushFor({ ...dm, prefs: { ...base.prefs, quiet: { on: true, from: "00:00", to: "23:30" } }, me: { name: "Maya Chen", timeZone: "UTC" } })).toBeNull()
		expect(pushFor({ ...dm, device: { ...on, permission: "denied" } })).toBeNull()
		expect(pushFor({ ...dm, device: { ...on, preview: false } })).toMatchObject({ title: "design-crit", body: "New message" })
		expect(pushFor({ ...base, parent: "p1", following: true })?.title).toBe("Ben Ortiz in #design-crit, in a thread")
		// a conversation's own push level wins over its notify level and the device's choice
		expect(pushFor({ ...base, conversation: { ...base.conversation, push: "all" } })).not.toBeNull()
		expect(pushFor({ ...dm, conversation: { ...dm.conversation, push: "nothing" } })).toBeNull()
		expect(pushFor({ ...dm, conversation: { ...dm.conversation, push: "mentions" } })).not.toBeNull()
		expect(pushFor({ ...base, device: { ...on, what: "all" }, conversation: { ...base.conversation, push: "mentions" } })).toBeNull()
		expect(pushFor({ ...base, conversation: { ...base.conversation, notify: "nothing", push: "all" } })).not.toBeNull()
		expect(shouldAskPush({ ...on, permission: "default" })).toBe(true)
		expect(shouldAskPush({ ...on, permission: "default", snoozed: true })).toBe(false)
		expect(pushSentence({ ...on, permission: "denied" })).toMatch(/blocked/u)
	})

	it("pushes the DM reply that arrives while the reader is elsewhere", () =>
		Effect.gen(function* () {
			const chat = yield* Chat
			const pushes = yield* Pushes
			const fiber = yield* pushes.pushes.pipe(Stream.take(1), Stream.runCollect, Effect.forkChild)
			yield* Effect.yieldNow
			yield* chat.post({ conversation: "dm-ben", id: "mine-1", body: "Got a minute?", at: "2026-12-09T15:00:00.000Z" })
			yield* TestClock.adjust("5 seconds")
			const [push] = yield* Fiber.join(fiber)
			expect(push).toMatchObject({ conversation: "dm-ben", title: "Ben Okafor", parent: null })
			yield* pushes.answer("denied")
			expect((yield* Effect.flip(pushes.set({ on: true }))).reason).toMatch(/blocked/u)
		}).pipe(
			Effect.provide(Pushes.sample("Test", "granted").pipe(Layer.provideMerge(Chat.sample))),
			Effect.provide(Layer.mergeAll(Layer.succeed(SampleLatency, 0), TestClock.layer())),
			Effect.runPromise,
		))

	it("asks the system once, then banners pushes except the conversation in view", () => {
		const s = Story.start(PushLogic, { place: "banner", system: "sample", open: "dm-ben" })
		s.loaded("device", { ...on, permission: "default", on: false })
		s.send(PushMessage.PressedTurnOn())
		s.resolve(SampleAnswer, PushMessage.Answered({ permission: "granted" }))
		s.resolve(AnswerPush, on)
		expect(s.current.model.notice?.text).toBe("On for this device.")
		const push = { id: "p", conversation: "dm-ben", parent: null, message: "m", title: "Ben Ortiz", body: "Hi", at: base.now }
		s.send(PushMessage.Heard({ push }))
		expect(s.current.model.shown).toBeNull()
		s.send(PushMessage.Heard({ push: { ...push, conversation: "design-crit" } }))
		expect(s.current.model.shown?.conversation).toBe("design-crit")
		s.resolve(ShowNotice, Component.noop).keepPending(WaitPush)
		s.send(PushMessage.PressedPush())
		s.emitted(PushEvents.RequestedOpen({ conversation: "design-crit", parent: null, message: "m" }))
		expect(s.current.model.shown).toBeNull()
		s.send(PushMessage.ToggledOn({ on: false }))
		s.resolve(SetPush, { ...on, on: false })
		expect(s.current.model.notice?.text).toBe("Off for this device.")
	})

	it("lists the reader's other devices, turns one off, and removes one", () =>
		Effect.gen(function* () {
			const pushes = yield* Pushes
			const { devices } = yield* pushes.others
			expect(devices.map((d) => d.name)).toEqual(["Phone", "Home desktop", "Tablet"])
			expect(yield* pushes.setOther({ id: "dev-phone", on: false })).toMatchObject({ name: "Phone", on: false })
			yield* pushes.forget("dev-tablet")
			expect((yield* pushes.others).devices.map((d) => [d.name, d.on])).toEqual([["Phone", false], ["Home desktop", false]])
			expect((yield* Effect.flip(pushes.forget("dev-tablet"))).reason).toBe("That device is gone.")
		}).pipe(
			Effect.provide(Pushes.sample("This browser", "granted").pipe(Layer.provideMerge(Chat.sample))),
			Effect.provide(Layer.mergeAll(Layer.succeed(SampleLatency, 0), TestClock.layer())),
			Effect.runPromise,
		))

	it("says what changed for another device", () => {
		const s = Story.start(OtherDevicesLogic, {})
		const phone = { id: "dev-phone", name: "Phone", kind: "phone" as const, on: true, lastActive: base.now }
		s.loaded("others", { now: base.now, devices: [phone] })
		s.send(OtherDevicesMessage.ToggledDevice({ id: "dev-phone", on: false }))
		expect(s.current.model.busy).toBe("dev-phone")
		s.resolve(SetOtherPush, { ...phone, on: false })
		expect(s.current.model.notice?.text).toBe("Off for Phone.")
		s.send(OtherDevicesMessage.PressedForget({ id: "dev-phone" }))
		s.resolve(ForgetDevice, Component.noop)
		expect(s.current.model.notice?.text).toBe("Removed Phone. It gets nothing until it signs in again.")
	})
})
