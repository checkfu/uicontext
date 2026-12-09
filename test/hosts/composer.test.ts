import * as Native from "@effect/ui-native/Native"
import { OpenTui } from "@effect/ui-opentui"
import { OpenTuiPlay } from "@effect/ui-opentui/testing"
import { Locator, Play, Story } from "effect/ui/testing"
import { Effect, Schema } from "effect"
import { UiSchema } from "effect/ui"
import { describe, expect, it } from "vitest"
import type { Actor } from "../../src/domain/Actor.ts"
import { addQuote, canSubmit, ComposerEvents, MAX_QUOTES, withQuotes, ComposerLogic, ComposerMessage, type ComposerModel, ComposerProps, fileUpload, waitingFiles } from "../../src/Composer.core.ts"
import { Composer as NativeComposer } from "../../src/native/Composer.ts"
import { Composer } from "../../src/tui/Composer.ts"
import { role, run } from "./native.ts"
import { Conversation, type ConversationLine } from "../../src/tui/Conversation.ts"

const scout: Actor = { id: "scout", name: "Scout", kind: "agent" }
const ada: Actor = { id: "ada", name: "Ada Lovelace", kind: "person" }
const composer = { label: "Message Scout", mentionables: [scout, ada] }

describe("composer core", () => {
	it("sends its quotes ahead of the message, each line behind a mark, and a quote alone", () => {
		expect(withQuotes(["Line one\n\nLine two"], "Why?")).toBe("> Line one\n>\n> Line two\n\nWhy?")
		const quotes = ["The sort lives in the address."]
		const s = Story.start(ComposerLogic, { ...composer, quotes })
		expect(canSubmit(s.model, { ...composer, quotes })).toBe(true)
		expect(canSubmit(s.model, composer)).toBe(false)
		s.send(ComposerMessage.SubmittedDraft())
		s.emitted(ComposerEvents.RequestedSend({ text: "> The sort lives in the address.", mode: null, queued: false, mentions: [] }), ComposerEvents.RequestedDraft({ text: "" }))
		s.send(ComposerMessage.ClickedRemoveQuote({ index: 0 })).emitted(ComposerEvents.RequestedRemoveQuote({ index: 0 }))
	})

	it("adds a quote once, cut to length, and refuses past the most a message takes", () => {
		expect(addQuote([], "  ").quotes).toEqual([])
		expect(addQuote(["a"], "a").quotes).toEqual(["a"])
		expect(addQuote([], "x".repeat(5000)).quotes[0]).toHaveLength(4000)
		const full = Array.from({ length: MAX_QUOTES }, (_, i) => `q${i}`)
		expect(addQuote(full, "one more")).toEqual({ quotes: full, refused: true })
	})

	it("runs with no host: drafts, picks a mention, and sends it with who it mentions", () => {
		const s = Story.start(ComposerLogic, composer)
		s.send(ComposerMessage.UpdatedDraft({ text: "@sc", caret: 3 })).emitted(ComposerEvents.RequestedDraft({ text: "@sc" }))
		s.send(ComposerMessage.PressedMentionKey({ key: "Enter" })).emitted(ComposerEvents.RequestedDraft({ text: "@Scout " }))
		s.send(ComposerMessage.UpdatedDraft({ text: "@Scout recap", caret: 12 })).emitted(ComposerEvents.RequestedDraft({ text: "@Scout recap" }))
		s.send(ComposerMessage.SubmittedDraft())
		s.emitted(
			ComposerEvents.RequestedSend({ text: "@Scout recap", mode: null, queued: false, mentions: [scout] }),
			ComposerEvents.RequestedDraft({ text: "" }),
		)
		expect(s.model.draft).toBe("")
	})

	it("brings back what was sent with Up, further back with Up again, and forward to empty with Down", () => {
		const s = Story.start(ComposerLogic, { ...composer, history: ["Page the table", "Keep the sort"] })
		s.send(ComposerMessage.PressedRecallKey({ direction: "up" })).emitted(ComposerEvents.RequestedDraft({ text: "Keep the sort" }))
		s.send(ComposerMessage.PressedRecallKey({ direction: "up" })).emitted(ComposerEvents.RequestedDraft({ text: "Page the table" }))
		// the oldest is as far back as it goes
		s.send(ComposerMessage.PressedRecallKey({ direction: "up" })).emitted(ComposerEvents.RequestedDraft({ text: "Page the table" }))
		s.send(ComposerMessage.PressedRecallKey({ direction: "down" })).emitted(ComposerEvents.RequestedDraft({ text: "Keep the sort" }))
		s.send(ComposerMessage.PressedRecallKey({ direction: "down" })).emitted(ComposerEvents.RequestedDraft({ text: "" }))
		// once the person edits it, the arrows move the caret again
		s.send(ComposerMessage.PressedRecallKey({ direction: "up" })).emitted(ComposerEvents.RequestedDraft({ text: "Keep the sort" }))
		s.send(ComposerMessage.UpdatedDraft({ text: "Keep the sort, and the page", caret: 27 })).emitted(ComposerEvents.RequestedDraft({ text: "Keep the sort, and the page" }))
		s.send(ComposerMessage.PressedRecallKey({ direction: "up" }))
		expect(s.model.draft).toBe("Keep the sort, and the page")
	})

	it("waits for every attached file to upload before Send, and says why one failed", () => {
		const file = (id: string) => ({ id, name: `${id}.png`, size: 1000, type: "image/png", preview: null })
		const model: ComposerModel = { draft: "Here", mode: null, files: [file("file-1"), file("file-2")] }
		const props = (uploads: ReadonlyArray<{ readonly id: string; readonly loaded?: number; readonly outcome?: { readonly _tag: "Accepted"; readonly request: string } | { readonly _tag: "Refused"; readonly request: string; readonly reason: string } }>) => ({ ...composer, attachments: true, uploads })
		// no `uploads`: files go with the message
		expect(canSubmit(model, { ...composer, attachments: true })).toBe(true)
		const going = props([{ id: "file-1", loaded: 250 }, { id: "file-2", outcome: { _tag: "Accepted", request: "file-2" } }])
		expect(fileUpload(model.files[0]!, going)).toEqual({ _tag: "Uploading", fraction: 0.25 })
		expect(waitingFiles(model, going).map((w) => w.file.id)).toEqual(["file-1"])
		expect(canSubmit(model, going)).toBe(false)
		const failed = props([{ id: "file-1", outcome: { _tag: "Refused", request: "file-1", reason: "The connection dropped." } }, { id: "file-2", outcome: { _tag: "Accepted", request: "file-2" } }])
		expect(fileUpload(model.files[0]!, failed)).toEqual({ _tag: "Failed", reason: "The connection dropped." })
		expect(canSubmit(model, failed)).toBe(false)
		const done = props([{ id: "file-1", outcome: { _tag: "Accepted", request: "file-1" } }, { id: "file-2", outcome: { _tag: "Accepted", request: "file-2" } }])
		expect(canSubmit(model, done)).toBe(true)
	})
})

describe("composer in the terminal", () => {
	it("types, picks a mention with Enter, and sends with Enter", () =>
		run(
			Effect.gen(function* () {
				const play = yield* OpenTuiPlay.make(Composer, { ...composer, autoFocus: true })
				yield* play.type("@ad")
				yield* play.expect(Locator.text("Ada Lovelace")).toExist()
				yield* play.pressKey("return")
				yield* play.expect(Locator.tag("input")).toHaveValue("@Ada Lovelace ")
				yield* play.type("hi")
				yield* play.pressKey("return")
				yield* play.expect(Locator.tag("input")).toHaveValue("")
			}),
		))

	it("takes no keys while another part of the screen has the keyboard", () =>
		run(
			Effect.gen(function* () {
				const play = yield* OpenTuiPlay.make(Composer, { ...composer, autoFocus: false, initialDraft: "draft" })
				yield* play.expect(Locator.tag("input")).toBeFocused(false)
				yield* play.expect(Locator.text("↵ send")).toBeAbsent()
				const pressed = yield* Effect.exit(play.pressKey("return"))
				expect(pressed._tag).toBe("Failure")
				yield* play.expect(Locator.tag("input")).toHaveValue("draft")
			}),
		))

	it("stops a running agent with Esc in an empty field", () =>
		run(
			Effect.gen(function* () {
				const play = yield* OpenTuiPlay.make(Composer, { ...composer, autoFocus: true, running: true })
				yield* play.expect(Locator.text("esc stop")).toExist()
				yield* play.type("x")
				yield* play.expect(Locator.text("↵ send")).toExist()
			}),
		))
})

const messages: ReadonlyArray<ConversationLine> = [
	{ id: "m1", actor: ada, body: "Recap the launch", at: "2026-12-04T09:00:00Z" },
	{ id: "m2", actor: scout, body: "Signups doubled", at: "2026-12-04T09:01:00Z", streaming: true },
	{ id: "m3", actor: scout, body: "", at: "2026-12-04T09:02:00Z" },
]

const Thread = OpenTui.component({ name: "Thread", model: Schema.Struct({}), message: Schema.Never }).make({
	init: () => ({}),
	update: {},
	view: (h) => Conversation(h, { messages, me: "ada", timeZone: "UTC", locale: "en" }),
})

describe("conversation in the terminal", () => {
	it("names who wrote each message, marks agents, and shows a reply still coming", () =>
		run(
			Effect.gen(function* () {
				const play = yield* OpenTuiPlay.make(Thread, {})
				yield* play.expect(Locator.text("You")).toExist()
				yield* play.expect(Locator.text("✦ Scout")).toHaveCount(2)
				yield* play.expect(Locator.text("Signups doubled ▍")).toExist()
				yield* play.expect(Locator.text("Thinking…")).toExist()
			}),
		))
})

// a parent for the native composer, as an app is: it places the caller's `tools` slot, which a root can't
const Heard = UiSchema.TaggedEnum({ Heard: { event: ComposerEvents } })
const Host = Native.component({ name: "Host", props: ComposerProps, model: Schema.Struct({ heard: Schema.Array(ComposerEvents) }), message: Heard }).make({
	init: () => ({ heard: [] }),
	update: { Heard: ($, { event }) => $.evolve({ heard: (all) => [...all, event] }) },
	view: (h) => NativeComposer(h, { props: h.props, onEmit: (event) => Heard.Heard({ event }) }),
})

describe("composer on native", () => {
	const press = { x: 0, y: 0 }
	const field = Locator.testId("composer-field")
	// what the field shows, and whether a mode's tab is on
	const shown = (play: { readonly root: { readonly get: (l: Locator.Locator) => unknown } }) => (play.root.get(field) as { readonly props?: { readonly value?: unknown } }).props?.value
	const selected = (play: { readonly root: { readonly get: (l: Locator.Locator) => unknown } }, name: string) =>
		(play.root.get(role("button", { name })) as { readonly props?: { readonly accessibilityState?: { readonly selected?: boolean } } }).props?.accessibilityState?.selected === true

	it("lists earlier messages, newest first, and puts the one picked in the field", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Host, { ...composer, history: ["Page the table", "Keep the sort"] })
				yield* play.fire(role("button", { name: "Earlier messages" }), "press", press)
				yield* play.fire(role("menuitem", { name: "Page the table" }), "press", press)
				expect(shown(play)).toBe("Page the table")
				yield* play.fire(field, "input", { value: "Page the table, 25 rows" })
				yield* play.expect(role("button", { name: "Earlier messages" })).toBeAbsent()
			}),
		))

	it("shows each quote above the field, removes one, and sends a quote alone", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Host, { ...composer, quotes: ["Keep the **sort** in the address"] })
				yield* play.expect(Locator.text("Keep the sort in the address")).toExist()
				yield* play.fire(role("button", { name: "Remove quote 1" }), "press", press)
				expect(play.root.model()?.heard).toContainEqual(ComposerEvents.RequestedRemoveQuote({ index: 0 }))
				yield* play.fire(role("button", { name: "Send" }), "press", press)
				expect(play.root.model()?.heard).toContainEqual(ComposerEvents.RequestedSend({ text: "> Keep the **sort** in the address", mode: null, queued: false, mentions: [] }))
			}),
		))

	it("types, taps a mention, and sends with the Send button", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Host, composer)
				yield* play.expect(role("button", { name: "Send" })).toExist()
				yield* play.fire(field, "input", { value: "@ad" })
				yield* play.fire(role("button", { name: "Ada Lovelace" }), "press", press)
				expect(shown(play)).toBe("@Ada Lovelace ")
				yield* play.fire(field, "input", { value: "@Ada Lovelace hi" })
				yield* play.expect(Locator.text("Ada Lovelace")).toBeAbsent()
				yield* play.fire(role("button", { name: "Send" }), "press", press)
				expect(shown(play)).toBe("")
				expect(play.root.model()?.heard).toContainEqual(ComposerEvents.RequestedSend({ text: "@Ada Lovelace hi", mode: null, queued: false, mentions: [ada] }))
			}),
		))

	it("takes a draft that arrives after it opened, until something is typed", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Host, { ...composer, initialDraft: "" })
				play.root.setProps({ ...composer, initialDraft: "saved on the way out" })
				yield* play.expect(field).toExist()
				expect(shown(play)).toBe("saved on the way out")
				yield* play.fire(field, "input", { value: "saved on the way out, and more" })
				play.root.setProps({ ...composer, initialDraft: "an older copy" })
				yield* play.expect(field).toExist()
				expect(shown(play)).toBe("saved on the way out, and more")
			}),
		))

	it("puts messages handed back ahead of what's typed, once each", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Host, composer)
				yield* play.fire(field, "input", { value: "and the footer" })
				play.root.setProps({ ...composer, returned: { id: "stop-1", text: "And the nav" } })
				yield* play.expect(field).toExist()
				expect(shown(play)).toBe("And the nav\n\nand the footer")
				yield* play.fire(field, "input", { value: "" })
				play.root.setProps({ ...composer, returned: { id: "stop-1", text: "And the nav" } })
				yield* play.expect(field).toExist()
				expect(shown(play)).toBe("")
			}),
		))

	it("formats the selection, switches modes, and stops a running agent", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Host, { ...composer, running: true, formatting: true, modes: [{ id: "agent", label: "Agent" }, { id: "ask", label: "Ask" }] })
				yield* play.fire(role("button", { name: "Stop" }), "press", press)
				expect(play.root.model()?.heard).toContainEqual(ComposerEvents.RequestedStop())
				yield* play.fire(role("button", { name: "Ask" }), "press", press)
				expect(selected(play, "Ask")).toBe(true)
				expect(selected(play, "Agent")).toBe(false)
				yield* play.fire(field, "input", { value: "ship it" })
				yield* play.fire(field, "selectionChange", { selection: { start: 5, end: 7 } })
				yield* play.fire(role("button", { name: "Show formatting" }), "press", press)
				yield* play.fire(role("button", { name: "Bold" }), "press", press)
				expect(shown(play)).toBe("ship **it**")
			}),
		))

	it("rests as one line beside Send when collapsible, and brings its tools back with focus or text", () =>
		run(
			Effect.gen(function* () {
				const schedule = role("button", { name: "Schedule message" })
				const play = yield* Play.make(Host, { ...composer, collapsible: true, schedule: [{ id: "later", label: "In an hour" }] })
				yield* play.expect(role("button", { name: "Send" })).toExist()
				yield* play.expect(schedule).toBeAbsent()
				yield* play.fire(field, "focus", {})
				yield* play.expect(schedule).toExist()
				yield* play.fire(field, "input", { value: "hi" })
				yield* play.fire(field, "blur", {})
				yield* play.expect(schedule).toExist()
				yield* play.fire(field, "input", { value: "" })
				yield* play.expect(schedule).toBeAbsent()
				yield* play.expect(role("button", { name: "Send" })).toExist()
			}),
		))

	it("says why it can't send, and takes no text then", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Host, { ...composer, disabledReason: "You've used this week's limit" })
				yield* play.expect(Locator.text("You've used this week's limit")).toExist()
				expect(play.root.get(field).props?.editable).toBe(false)
			}),
		))
})
