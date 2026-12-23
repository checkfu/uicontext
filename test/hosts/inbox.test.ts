import { OpenTuiPlay } from "@effect/ui-opentui/testing"
import { Locator, Play, Story, TestHost } from "effect/ui/testing"
import { TestDevice } from "@effect/ui-native/testing"
import * as Native from "@effect/ui-native/Native"
import { UiSchema } from "effect/ui"
import { Effect, Layer, Schema, type Scope } from "effect"
import { describe, expect, it } from "vitest"
import { InboxCoreMessage, InboxEvents, type InboxItem, InboxLogic, InboxProps } from "../../src/Inbox.core.ts"
import { Inbox as NativeInbox } from "../../src/native/Inbox.ts"
import { Inbox as TuiInbox } from "../../src/tui/Inbox.ts"
import { role } from "./native.ts"
import { ThemeProvider } from "../../src/native/Theme.ts"

const row = (n: number, extra: Partial<InboxItem> = {}): InboxItem => ({
	id: `n${n}`,
	title: `Issue ${n}`,
	summary: `Change ${n}`,
	prefix: `ENG-${n}`,
	href: `/issues/${n}`,
	at: "2026-11-30T08:00:00Z",
	read: n !== 1,
	...extra,
})

const props: InboxProps = {
	label: "Issues",
	items: [row(1), row(2), row(3)],
	now: "2026-11-30T10:00:00Z",
	snoozeChoices: [{ label: "Tomorrow", until: "2026-12-01T09:00:00Z" }],
}

const run = <A, E>(effect: Effect.Effect<A, E, Scope.Scope | TestHost.TestHost>) =>
	effect.pipe(Effect.scoped, Effect.provide(TestHost.layer()), Effect.runPromise)

describe("inbox core", () => {
	it("runs with no host: moves, opens, and hands focus on when a row is done", () => {
		const s = Story.start(InboxLogic, props)
		s.send(InboxCoreMessage.PressedKey({ key: "j" }))
		expect(s.model.focus).toBe("n2")
		s.send(InboxCoreMessage.PressedKey({ key: "Enter" })).emitted(InboxEvents.RequestedOpen({ item: "n2" }))
		s.send(InboxCoreMessage.PressedKey({ key: "e" })).emitted(InboxEvents.RequestedDone({ item: "n2" }))
		expect(s.model.focus).toBe("n3")
		s.send(InboxCoreMessage.PressedKey({ key: "s" }))
		expect(s.model.snoozing).toBe("n3")
	})
})

describe("inbox in the terminal", () => {
	it("moves with j and k, opens with Enter, marks done with e, and snoozes with s then a number", () =>
		run(
			Effect.gen(function* () {
				const play = yield* OpenTuiPlay.make(TuiInbox, props)
				yield* play.expect(Locator.text("Issue 1")).toExist()
				yield* play.expect(Locator.text("Unread 1")).toExist()
				// the details beside the list follow the focused row
				yield* play.pressKey("j")
				yield* play.expect(Locator.text("Change 2")).toExist()
				yield* play.expect(Locator.text("Change 1", { exact: false })).toBeAbsent()
				yield* play.pressKey("return")
				expect(play.root.emitted).toContainEqual(InboxEvents.RequestedOpen({ item: "n2" }))
				yield* play.pressKey("e")
				expect(play.root.emitted).toContainEqual(InboxEvents.RequestedDone({ item: "n2" }))
				yield* play.expect(Locator.text("Change 3")).toExist()
				yield* play.pressKey("s")
				yield* play.expect(Locator.text("Tomorrow", { exact: false })).toExist()
				yield* play.pressKey("escape")
				yield* play.expect(Locator.text("Tomorrow", { exact: false })).toBeAbsent()
				yield* play.pressKey("v")
				yield* play.expect(Locator.text("Issue 2", { exact: false })).toBeAbsent()
				yield* play.expect(Locator.text("Issue 1")).toExist()
			}),
		))
})

// a parent for the native inbox, as an app is: it fills the views row's `trailing` slot, which a
// root can't place
const Heard = UiSchema.TaggedEnum({ Heard: { event: InboxEvents } })
const Host = Native.component({ name: "Host", props: InboxProps, model: Schema.Struct({ heard: Schema.Array(InboxEvents) }), message: Heard }).make({
	init: () => ({ heard: [] }),
	update: { Heard: ($, { event }) => $.evolve({ heard: (all) => [...all, event] }) },
	view: (h) => NativeInbox(h, { props: h.props, onEmit: (event) => Heard.Heard({ event }), slots: { trailing: h.text.prop("testID", "inbox-tools").children("Tools") } }),
})

// the host under the app's theme, which follows the device's text size
const Themed = Native.component({ name: "Themed", props: InboxProps, model: Schema.Null, message: Schema.Never }).make({
	init: () => null,
	update: ($) => $.model,
	view: (h) => ThemeProvider(h, { view: () => Host(h, { key: "host", props: h.props }) }),
})

describe("inbox on native", () => {
	// at the largest text sizes a time beside the title left it a word or two
	it("puts the time under the summary at the largest text sizes, so the title keeps the width", async () => {
		const layout = (fontScale: number) =>
			Effect.gen(function* () {
				;(yield* TestDevice.TestDevice).setFontScale(fontScale)
				const play = yield* Play.make(Themed, props)
				yield* play.expect(Locator.testId("inbox-time-n1")).toExist()
				const body = play.root.get(Locator.testId("inbox-row-n1"))
				const time = play.root.get(Locator.testId("inbox-time-n1"))
				const title = play.root.get(Locator.text("ENG-1  Issue 1"))
				return { under: (body.children ?? []).includes(time), lines: title.props?.["numberOfLines"] }
			}).pipe(Effect.scoped, Effect.provide(Layer.mergeAll(TestHost.layer(), TestDevice.layer("ios"))), Effect.runPromise)
		expect(await layout(1)).toEqual({ under: false, lines: 1 })
		expect(await layout(1.65)).toEqual({ under: true, lines: 2 })
	})

	it("draws pressable rows; a tap opens one, and Done asks for that row", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Host, props)
				yield* play.expect(Locator.text("ENG-1  Issue 1")).toExist()
				// the caller's tools end the views row
				yield* play.expect(Locator.testId("inbox-tools").pipe(Locator.inside(role("tablist", { name: "Issues views" })))).toExist()
				yield* play.expect(Locator.text("Unread 1")).toExist()
				yield* play.fire(Locator.text("ENG-2  Issue 2"), "press", { x: 0, y: 0 })
				expect(play.root.model()?.heard).toContainEqual(InboxEvents.RequestedOpen({ item: "n2" }))
				yield* play.fire(role("button", { name: "Done" }).pipe(Locator.inside(Locator.testId("inbox-item-n2"))), "press", { x: 0, y: 0 })
				expect(play.root.model()?.heard).toContainEqual(InboxEvents.RequestedDone({ item: "n2" }))
			}),
		))

	it("reads each row as one sentence, and shows a waiting row's answers as buttons", () =>
		run(
			Effect.gen(function* () {
				const waiting = row(4, { needsYou: true, actions: [{ id: "allow", label: "Allow", tone: "accent" }, { id: "deny", label: "Deny" }] })
				const play = yield* Play.make(Host, { ...props, items: [waiting, ...props.items] })
				yield* play.expect(role("button", { name: "ENG-4 Issue 4, 2h ago, Needs you. Change 4" })).toExist()
				yield* play.expect(role("button", { name: "ENG-1 Issue 1, 2h ago. Change 1. Unread" })).toExist()
				yield* play.fire(role("button", { name: "Allow" }), "press", { x: 0, y: 0 })
				yield* play.fire(role("button", { name: "Unread 1" }), "press", { x: 0, y: 0 })
				yield* play.expect(Locator.text("ENG-2  Issue 2")).toBeAbsent()
				yield* play.expect(Locator.text("ENG-1  Issue 1")).toExist()
			}),
		))
})
