import * as Native from "@effect/ui-native/Native"
import { TestDevice } from "@effect/ui-native/testing"
import { Component, UiSchema } from "effect/ui"
import { Locator, Play, TestHost } from "effect/ui/testing"
import { Effect, Schema } from "effect"
import { describe, expect, it } from "vitest"
import { Block } from "../../src/Blocks.ts"
import { only } from "../../src/Emit.ts"
import { type SampleFile, sampleFilePicker } from "../../src/FilePicker.core.ts"
import { fieldContent, fieldText, fieldTrigger, insertBlockAfter, splitField, typeInField } from "../../src/Editor.core.ts"
import { Editor } from "../../src/native/Editor.ts"
import { LayoutProvider } from "../../src/native/Layout.ts"
import { role, run } from "./native.ts"

const press = { x: 0, y: 0 }
const ada = { kind: "person", id: "ada", label: "Ada Lovelace" }
const doc: ReadonlyArray<Block> = [
	{ id: "a", type: "heading1", content: [{ text: "Launch" }] },
	{ id: "b", type: "paragraph", content: [{ text: "Ship it on " }, { text: "Friday", marks: ["bold"] }] },
	{ id: "c", type: "bulleted", content: [{ text: "Notes" }] },
]
const props = { id: "page", label: "Page", blocks: doc, mentions: true, mentionOptions: [ada] }

type Played = { readonly root: { readonly get: (l: Locator.Locator) => unknown; readonly emitted: ReadonlyArray<unknown> } }
const value = (play: Played, id: string) => (play.root.get(Locator.testId(`block-${id}`)) as { readonly props?: { readonly value?: unknown } }).props?.value
const plainTextOf = (b: Block) => b.content.map((i) => i.text).join("")
/** The blocks the editor reported last. */
const latest = (play: Played) =>
	(play.root.emitted.filter((e): e is { readonly _tag: "RequestedChange"; readonly blocks: ReadonlyArray<Block> } => (e as { readonly _tag: string })._tag === "RequestedChange").at(-1)?.blocks ?? [])

describe("block fields", () => {
	it("reads a block into its field and back, marks, links and mentions included", () => {
		const block: Block = {
			id: "x",
			type: "paragraph",
			content: [
				{ text: "hi " },
				{ text: "both", marks: ["bold", "italic"] },
				{ text: " under", marks: ["underline"] },
				{ text: "Ada Lovelace", mention: ada },
				{ text: " docs", href: "https://example.com" },
			],
		}
		const text = fieldText(block)
		expect(text).toBe("hi **_both_**<u> under</u>@Ada Lovelace[ docs](https://example.com)")
		expect(fieldContent(block, text, [ada])).toEqual(block.content)
	})

	it("splits at the caret, turns Markdown prefixes into blocks, and finds the trigger", () => {
		const list: ReadonlyArray<Block> = [{ id: "l", type: "bulleted", content: [] }]
		expect(splitField(list, "l", "one two", 3, [], () => "n").blocks).toEqual([
			{ id: "l", type: "bulleted", content: [{ text: "one" }] },
			{ id: "n", type: "bulleted", content: [{ text: " two" }] },
		])
		const line: ReadonlyArray<Block> = [{ id: "p", type: "paragraph", content: [] }]
		expect(typeInField(line, "p", "[] ", 3, []).blocks[0]).toMatchObject({ type: "todo", checked: false, content: [] })
		expect(fieldTrigger(line[0]!, "see /he", 7, [], true)).toEqual({ kind: "slash", block: "p", from: 4, query: "he" })
		expect(fieldTrigger(line[0]!, "a@b", 3, [], true)).toBeNull()
		expect(insertBlockAfter(line, "p", "divider", () => "d").blocks.map((b) => b.type)).toEqual(["paragraph", "divider", "paragraph"])
	})
})

describe("native editor", () => {
	it("types in a block, and a mark wraps the selection", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Editor, props)
				const field = Locator.testId("block-b")
				yield* play.expect(field).toBeAbsent()
				yield* play.fire(Locator.testId("text-b"), "press", press)
				expect(value(play, "b")).toBe("Ship it on **Friday**")
				yield* play.fire(field, "focus", {})
				yield* play.fire(field, "input", { value: "Ship it on **Friday** at noon" })
				expect(latest(play).find((b) => b.id === "b")?.content).toEqual([{ text: "Ship it on " }, { text: "Friday", marks: ["bold"] }, { text: " at noon" }])
				yield* play.fire(field, "selectionChange", { selection: { start: 0, end: 4 } })
				yield* play.fire(role("button", { name: "Italic" }), "press", press)
				expect(value(play, "b")).toBe("_Ship_ it on **Friday** at noon")
				expect(latest(play).find((b) => b.id === "b")?.content[0]).toEqual({ text: "Ship", marks: ["italic"] })
				yield* play.fire(role("button", { name: "Done" }), "press", press)
				yield* play.expect(role("toolbar")).toBeAbsent()
				// out of the field, the marks are drawn
				yield* play.expect(Locator.text("_Ship_ it on **Friday** at noon", { exact: false })).toBeAbsent()
				yield* play.expect(Locator.testId("text-b")).toExist()
			}),
		))

	it("draws only the blocks near the screen on a long page", () =>
		run(
			Effect.gen(function* () {
				const long = Array.from({ length: 80 }, (_, i): Block => ({ id: `r${i}`, type: "paragraph", content: [{ text: `Line ${i}` }] }))
				const play = yield* Play.make(Editor, { id: "page", label: "Page", blocks: long })
				const drawn = Locator.all(play.root.container, Locator.make("rows", (root) => Locator.elements(root).filter((n) => String(n.props?.["testID"] ?? "").startsWith("row-")))).length
				expect(drawn).toBeGreaterThan(0)
				expect(drawn).toBeLessThan(long.length)
				yield* play.expect(Locator.testId("text-r0")).toExist()
				yield* play.expect(Locator.testId("text-r79")).toBeAbsent()
			}),
		))

	it("typing in one block changes nothing in the others", () =>
		run(
			Effect.gen(function* () {
				const long = Array.from({ length: 60 }, (_, i): Block => ({ id: `r${i}`, type: "paragraph", content: [{ text: `Line ${i}` }] }))
				const play = yield* Play.make(Editor, { id: "page", label: "Page", blocks: long })
				yield* play.fire(Locator.testId("text-r3"), "press", press)
				const host = (yield* TestHost.TestHost).host
				host.clearOperations()
				yield* play.fire(Locator.testId("block-r3"), "input", { value: "Line 3, longer" })
				yield* TestHost.settle
				expect(host.operations().filter((o) => !o.startsWith("prop <input>") && !o.startsWith("prop <scroll>"))).toEqual([])
			}),
		))

	it("opens the block menu on '/', and the pick turns the line into that kind", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Editor, props)
				const field = Locator.testId("block-b")
				yield* play.fire(Locator.testId("text-b"), "press", press)
				yield* play.fire(field, "input", { value: "/" })
				yield* play.expect(Locator.testId("editor-search")).toExist()
				yield* play.fire(Locator.testId("editor-search"), "input", { value: "todo" })
				yield* play.fire(role("button", { name: "To-do list, Track tasks with check boxes." }), "press", press)
				yield* play.expect(Locator.testId("editor-search")).toBeAbsent()
				expect(latest(play).find((b) => b.id === "b")).toMatchObject({ type: "todo", content: [] })
				yield* play.expect(role("checkbox")).toExist()
			}),
		))

	it("starts a block on Return, joins it back on Backspace, and adds one from the toolbar", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Editor, props)
				const field = Locator.testId("block-c")
				yield* play.fire(Locator.testId("text-c"), "press", press)
				yield* play.fire(field, "selectionChange", { selection: { start: 2, end: 2 } })
				yield* play.fire(field, "submit", { value: "Notes" })
				const split = latest(play)
				expect(split.map((b) => [b.type, fieldText(b)])).toEqual([["heading1", "Launch"], ["paragraph", "Ship it on **Friday**"], ["bulleted", "No"], ["bulleted", "tes"]])
				const fresh = split[3]!.id
				yield* play.fire(Locator.testId(`block-${fresh}`), "focus", {})
				yield* play.fire(Locator.testId(`block-${fresh}`), "selectionChange", { selection: { start: 0, end: 0 } })
				yield* play.fire(Locator.testId(`block-${fresh}`), "keyPress", { key: "Backspace" })
				// a list item steps out to text first, then joins the line above
				expect(latest(play).at(-1)).toMatchObject({ id: fresh, type: "paragraph" })
				yield* play.fire(Locator.testId(`block-${fresh}`), "keyPress", { key: "Backspace" })
				expect(latest(play).map((b) => fieldText(b))).toEqual(["Launch", "Ship it on **Friday**", "Notes"])
				yield* play.fire(role("button", { name: "Insert" }), "press", press)
				yield* play.fire(role("button", { name: "Divider, Visually divide blocks." }), "press", press)
				expect(latest(play).map((b) => b.type)).toEqual(["heading1", "paragraph", "bulleted", "divider", "paragraph"])
			}),
		))

	it("offers the date a few words after '@' name, and puts it in the text", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Editor, { ...props, dates: { now: new Date(2026, 11, 8, 14, 30).toISOString() } })
				const field = Locator.testId("block-b")
				yield* play.fire(Locator.testId("text-b"), "press", press)
				yield* play.fire(field, "input", { value: "Ship it on **Friday** @next fri" })
				yield* play.fire(Locator.testId("mention-2026-12-18"), "press", press)
				expect(latest(play).find((b) => b.id === "b")?.content.at(-2)?.mention).toMatchObject({ kind: "date", id: "2026-12-18" })
			}),
		))

	it("offers people for '@' above the keyboard", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Editor, props)
				const field = Locator.testId("block-b")
				yield* play.fire(Locator.testId("text-b"), "press", press)
				yield* play.fire(field, "input", { value: "Ship it on **Friday** @ad" })
				expect(play.root.emitted).toContainEqual({ _tag: "RequestedQueryMention", id: "page", query: "ad" })
				yield* play.fire(role("button", { name: "Ada Lovelace" }), "press", press)
				expect(latest(play).find((b) => b.id === "b")?.content.at(-2)).toEqual({ text: "Ada Lovelace", mention: ada })
				expect(value(play, "b")).toBe("Ship it on **Friday** @Ada Lovelace ")
				// a space typed out of habit after the mention's own isn't doubled; the next word is
				yield* play.fire(Locator.testId("block-b"), "selectionChange", { selection: { start: 36, end: 36 } })
				yield* play.fire(Locator.testId("block-b"), "input", { value: "Ship it on **Friday** @Ada Lovelace  " })
				expect(value(play, "b")).toBe("Ship it on **Friday** @Ada Lovelace ")
				yield* play.fire(Locator.testId("block-b"), "input", { value: "Ship it on **Friday** @Ada Lovelace and" })
				expect(latest(play).find((b) => b.id === "b")?.content.at(-1)).toEqual({ text: " and" })
			}),
		))

	it("turns a block into another kind, or deletes it", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Editor, props)
				yield* play.fire(Locator.testId("text-a"), "press", press)
				yield* play.fire(role("button", { name: "Turn into" }), "press", press)
				yield* play.fire(role("button", { name: "Quote, Capture a quote." }), "press", press)
				expect(latest(play)[0]).toMatchObject({ id: "a", type: "quote" })
				yield* play.fire(role("button", { name: "Turn into" }), "press", press)
				yield* play.fire(Locator.testId("editor-delete"), "press", press)
				expect(latest(play).map((b) => b.id)).toEqual(["b", "c"])
			}),
		))
})

describe("moving blocks on native", () => {
	const gesture = (dy: number) => ({ x0: 0, y0: 0, moveX: 0, moveY: dy, dx: 0, dy, vx: 0, vy: 0, numberActiveTouches: 1 })
	const rows = [
		{ id: "a", type: "paragraph", content: [{ text: "One" }] },
		{ id: "b", type: "bulleted", content: [{ text: "Two" }] },
		{ id: "c", type: "bulleted", indent: 1, content: [{ text: "Two, nested" }] },
		{ id: "d", type: "divider", content: [] },
		{ id: "e", type: "paragraph", content: [{ text: "Three" }] },
	] satisfies ReadonlyArray<Block>

	it("picks a block up with a long press and drops it where it's carried, children and all", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Editor, { id: "page", label: "Page", blocks: rows })
				// each row is 40 points tall, in order
				const lay = (order: ReadonlyArray<string>) =>
					Effect.forEach(order, (id, i) => play.fire(Locator.testId(`row-${id}`), "layout", { layout: { x: 0, y: i * 40, width: 350, height: 40 } }), { discard: true })
				yield* lay(["a", "b", "c", "d", "e"])
				yield* play.fire(Locator.testId("text-b"), "longPress", press)
				// carried past the divider's middle, not yet past the last line's
				yield* play.fire(Locator.testId("drag-b"), "pan", gesture(100))
				yield* play.expect(Locator.testId("drop")).toHaveCount(1)
				yield* play.fire(Locator.testId("drag-b"), "pan", gesture(130))
				yield* play.fire(Locator.testId("drag-b"), "panEnd", gesture(130))
				yield* play.expect(Locator.testId("drop")).toBeAbsent()
				expect(latest(play).map((b) => b.id)).toEqual(["a", "d", "e", "b", "c"])
				// the divider has no text, and moves too
				yield* lay(["a", "d", "e", "b", "c"])
				yield* play.fire(Locator.testId("text-d"), "longPress", press)
				yield* play.fire(Locator.testId("drag-d"), "pan", gesture(-45))
				yield* play.fire(Locator.testId("drag-d"), "panEnd", gesture(-45))
				expect(latest(play).map((b) => b.id)).toEqual(["d", "a", "e", "b", "c"])
			}),
		))

	it("opens a block's actions when a long press lets go without carrying it", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Editor, { id: "page", label: "Page", blocks: rows })
				yield* play.fire(Locator.testId("text-b"), "longPress", press)
				yield* play.fire(Locator.testId("text-b"), "pressOut", press)
				// a moment later, with no carry, its actions open
				yield* Effect.sleep("200 millis")
				yield* play.expect(Locator.testId("block-action-duplicate")).toHaveCount(1)
				yield* play.fire(Locator.testId("block-action-duplicate"), "press", press)
				const copied = latest(play)
				expect(copied.map((b) => plainTextOf(b))).toEqual(["One", "Two", "Two, nested", "Two", "Two, nested", "", "Three"])
				yield* play.fire(Locator.testId("text-a"), "longPress", press)
				yield* play.fire(Locator.testId("text-a"), "pressOut", press)
				yield* Effect.sleep("200 millis")
				yield* play.expect(Locator.testId("block-action-delete")).toHaveCount(1)
				// the first block can't move up
				yield* play.expect(Locator.testId("block-action-moveUp")).toBeAbsent()
				yield* play.fire(Locator.testId("block-action-moveDown"), "press", press)
				expect(latest(play).map((b) => plainTextOf(b)).slice(0, 4)).toEqual(["Two", "Two, nested", "One", "Two"])
			}),
		))

	it("colors a block and comments on it from its actions, as the web's block menu does", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Editor, { id: "page", label: "Page", blocks: rows, actions: [{ id: "comment", label: "Comment" }] })
				const open = (id: string) =>
					Effect.gen(function* () {
						yield* play.fire(Locator.testId(`text-${id}`), "longPress", press)
						yield* play.fire(Locator.testId(`text-${id}`), "pressOut", press)
						yield* Effect.sleep("200 millis")
					})
				yield* open("b")
				yield* play.fire(Locator.testId("block-action-color"), "press", press)
				yield* play.fire(Locator.testId("color-blue"), "press", press)
				expect(latest(play).find((b) => b.id === "b")?.color).toBe("blue")
				// back to no color
				yield* open("b")
				yield* play.fire(Locator.testId("block-action-color"), "press", press)
				yield* play.fire(Locator.testId("color-default"), "press", press)
				expect(latest(play).find((b) => b.id === "b")?.color).toBeUndefined()
				// Comment asks the app about the whole block
				yield* open("b")
				yield* play.fire(Locator.testId("block-action-app-comment"), "press", press)
				const asked = play.root.emitted.flatMap((e) => (e._tag === "RequestedAction" ? [[e.action, e.text]] : []))
				expect(asked).toEqual([["comment", "Two"]])
			}),
		))

	it("links the picked words to an address or a page found by name, as the web's link form does", () =>
		run(
			Effect.gen(function* () {
				const roadmap = { kind: "page", id: "road", label: "Roadmap", href: "/pages/road", icon: "🗺️" }
				const play = yield* Play.make(Editor, { ...props, mentionOptions: [ada, roadmap] })
				const field = Locator.testId("block-c")
				yield* play.fire(Locator.testId("text-c"), "press", press)
				yield* play.fire(field, "focus", {})
				yield* play.fire(field, "selectionChange", { selection: { start: 0, end: 5 } })
				yield* play.fire(Locator.testId("editor-link"), "press", press)
				yield* play.fire(Locator.testId("editor-link-address"), "input", { value: "road" })
				yield* play.fire(Locator.testId("link-page-road"), "press", press)
				expect(value(play, "c")).toBe("[Notes](/pages/road)")
				expect(latest(play).find((b) => b.id === "c")?.content).toEqual([{ text: "Notes", href: "/pages/road" }])
				// nothing picked: the address is the words
				yield* play.fire(field, "input", { value: "[Notes](/pages/road) see " })
				yield* play.fire(field, "selectionChange", { selection: { start: 25, end: 25 } })
				yield* play.fire(Locator.testId("editor-link"), "press", press)
				yield* play.fire(Locator.testId("editor-link-address"), "input", { value: "example.com" })
				yield* play.fire(Locator.testId("editor-link-apply"), "press", press)
				expect(value(play, "c")).toBe("[Notes](/pages/road) see [example.com](https://example.com)")
			}),
		))

	it("moves a block to another page from its actions", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Editor, { id: "page", label: "Page", blocks: rows, moveTargets: [{ id: "p-plan", label: "Plan", icon: "🗺️" }] })
				yield* play.fire(Locator.testId("text-b"), "longPress", press)
				yield* play.fire(Locator.testId("text-b"), "pressOut", press)
				yield* Effect.sleep("200 millis")
				yield* play.fire(Locator.testId("block-action-moveTo"), "press", press)
				yield* play.fire(Locator.testId("move-to-p-plan"), "press", press)
				// it leaves with what's nested under it
				expect(latest(play).map((b) => b.id)).toEqual(["a", "d", "e"])
				const moved = play.root.emitted.flatMap((e) => (e._tag === "RequestedMoveBlocks" ? [[e.to, e.blocks.map((b) => b.id)]] : []))
				expect(moved).toEqual([["p-plan", ["b", "c"]]])
			}),
		))

	it("a long press that carries the block doesn't open its actions", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Editor, { id: "page", label: "Page", blocks: rows })
				yield* play.fire(Locator.testId("text-e"), "longPress", press)
				yield* play.fire(Locator.testId("drag-e"), "pan", gesture(-30))
				// the carry took the touch, which ended the press
				yield* play.fire(Locator.testId("text-e"), "pressOut", press)
				yield* Effect.sleep("200 millis")
				yield* play.expect(Locator.testId("block-action-delete")).toBeAbsent()
				yield* play.fire(Locator.testId("drag-e"), "panEnd", gesture(-30))
			}),
		))

	it("moves a block up or down from the screen reader's actions", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Editor, { id: "page", label: "Page", blocks: rows })
				yield* play.fire(Locator.testId("text-e"), "accessibilityAction", { actionName: "moveUp" })
				expect(latest(play).map((b) => b.id)).toEqual(["a", "b", "c", "e", "d"])
			}),
		))
})

describe("depth and columns on native", () => {
	const carry = (dx: number, dy: number) => ({ x0: 0, y0: 0, moveX: dx, moveY: dy, dx, dy, vx: 0, vy: 0, numberActiveTouches: 1 })

	it("nests a carried block under the one above when it's carried a step across, as the web does", () =>
		run(
			Effect.gen(function* () {
				const blocks: ReadonlyArray<Block> = [
					{ id: "x", type: "paragraph", content: [{ text: "One" }] },
					{ id: "y", type: "bulleted", content: [{ text: "Two" }] },
					{ id: "z", type: "paragraph", content: [{ text: "Three" }] },
				]
				const play = yield* Play.make(Editor, { id: "page", label: "Page", blocks })
				yield* Effect.forEach(["x", "y", "z"], (id, i) => play.fire(Locator.testId(`row-${id}`), "layout", { layout: { x: 0, y: i * 40, width: 350, height: 40 } }), { discard: true })
				yield* play.fire(Locator.testId("text-z"), "longPress", press)
				// a little across is a wobble, not a step
				yield* play.fire(Locator.testId("drag-z"), "pan", carry(10, 0))
				yield* play.expect(Locator.testId("drop")).toBeAbsent()
				yield* play.fire(Locator.testId("drag-z"), "pan", carry(40, 0))
				yield* play.expect(Locator.testId("drop")).toHaveCount(1)
				yield* play.fire(Locator.testId("drag-z"), "panEnd", carry(40, 0))
				expect(latest(play).map((b) => [b.id, b.indent ?? 0])).toEqual([["x", 0], ["y", 0], ["z", 1]])
			}),
		))

	const columns: ReadonlyArray<Block> = [
		{ id: "t", type: "paragraph", content: [{ text: "Above" }] },
		{ id: "l1", type: "paragraph", content: [{ text: "Left one" }], column: 0 },
		{ id: "l2", type: "paragraph", content: [{ text: "Left two" }], column: 0 },
		{ id: "r1", type: "paragraph", content: [{ text: "Right one" }], column: 1 },
		{ id: "z", type: "paragraph", content: [{ text: "Below" }] },
	]
	const HostMessage = UiSchema.TaggedEnum({ Edited: { blocks: Schema.Array(Block) } })
	const Host = Native.component({ name: "ColumnsHost", props: Schema.Struct({}), model: Schema.Struct({ blocks: Schema.Array(Block) }), message: HostMessage }).make({
		init: () => ({ blocks: columns }),
		update: { Edited: ($, { blocks }) => $.evolve({ blocks }) },
		view: (h, model) =>
			LayoutProvider(h, {
				view: () =>
					h.view.children(
						Editor(h, { key: "doc", props: { id: "page", label: "Page", blocks: model.blocks }, onEmit: only({ RequestedChange: ({ blocks }) => HostMessage.Edited({ blocks }) }) }),
						h.text.prop("testID", "held").children(model.blocks.map((b) => `${b.id}${b.column === undefined ? "" : `@${b.column}`}`).join(" ")),
					),
			}),
	})
	const held = (play: Played) => Locator.textOf(play.root.get(Locator.testId("held")) as Locator.Node)
	const at = <A, E>(size: { readonly width: number; readonly height: number }, journey: (play: Played & Play.Play<unknown, unknown, unknown, unknown>) => Effect.Effect<A, E, unknown>) =>
		run(
			Effect.gen(function* () {
				const device = yield* TestDevice.TestDevice
				device.resize(size)
				const play = yield* Play.make(Host, {})
				return yield* journey(play as never)
			}),
		)

	it("puts in 2 columns from the / menu", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Editor, { id: "page", label: "Page", blocks: [{ id: "p", type: "paragraph", content: [] }] })
				yield* play.fire(Locator.testId("block-p"), "focus", {})
				yield* play.fire(Locator.testId("block-p"), "input", { value: "/" })
				yield* play.fire(Locator.testId("menu-t:columns-2"), "press", press)
				expect(latest(play).map((b) => b.column ?? null)).toEqual([0, 1, null])
			}),
		))

	it("sets columns side by side on a tablet and stacks them on a phone", async () => {
		await at({ width: 1180, height: 820 }, (play) => play.expect(Locator.testId("columns-l1")).toHaveCount(1))
		await at({ width: 390, height: 844 }, (play) => play.expect(Locator.testId("columns-l1")).toBeAbsent())
	})

	it("carries a block within its column on a tablet", () =>
		at({ width: 1180, height: 820 }, (play) =>
			Effect.gen(function* () {
				yield* play.fire(Locator.testId("row-t"), "layout", { layout: { x: 0, y: 0, width: 900, height: 40 } })
				yield* play.fire(Locator.testId("columns-l1"), "layout", { layout: { x: 0, y: 40, width: 900, height: 80 } })
				yield* play.fire(Locator.testId("row-l1"), "layout", { layout: { x: 0, y: 0, width: 440, height: 40 } })
				yield* play.fire(Locator.testId("row-l2"), "layout", { layout: { x: 0, y: 40, width: 440, height: 40 } })
				yield* play.fire(Locator.testId("row-r1"), "layout", { layout: { x: 0, y: 0, width: 440, height: 40 } })
				yield* play.fire(Locator.testId("row-z"), "layout", { layout: { x: 0, y: 120, width: 900, height: 40 } })
				yield* play.fire(Locator.testId("text-l2"), "longPress", press)
				yield* play.fire(Locator.testId("drag-l2"), "pan", carry(0, -45))
				yield* play.fire(Locator.testId("drag-l2"), "panEnd", carry(0, -45))
				expect(held(play)).toBe("t l2@0 l1@0 r1@1 z")
				// Below, carried up from outside, lands above the whole run
				yield* play.fire(Locator.testId("columns-l2"), "layout", { layout: { x: 0, y: 40, width: 900, height: 80 } })
				yield* play.fire(Locator.testId("text-z"), "longPress", press)
				yield* play.fire(Locator.testId("drag-z"), "pan", carry(0, -100))
				yield* play.fire(Locator.testId("drag-z"), "panEnd", carry(0, -100))
				expect(held(play)).toBe("t z l2@0 l1@0 r1@1")
			}),
		))
})

describe("block actions and a tablet's keyboard on native", () => {
	const blocks: ReadonlyArray<Block> = [
		{ id: "a", type: "bulleted", content: [{ text: "One" }] },
		{ id: "b", type: "bulleted", content: [{ text: "Two" }] },
	]
	const open = (play: Played & Play.Play<unknown, unknown, unknown, unknown>, id: string) =>
		Effect.gen(function* () {
			yield* play.fire(Locator.testId(`text-${id}`), "longPress", press)
			yield* play.fire(Locator.testId(`text-${id}`), "pressOut", press)
			yield* Effect.sleep("200 millis")
		})

	it("searches a block's actions, kinds and colors included", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Editor, { id: "page", label: "Page", blocks })
				yield* open(play as never, "b")
				yield* play.fire(Locator.testId("editor-search-actions"), "input", { value: "dup" })
				yield* play.expect(Locator.testId("block-action-duplicate")).toHaveCount(1)
				yield* play.expect(Locator.testId("block-action-delete")).toBeAbsent()
				yield* play.fire(Locator.testId("editor-search-actions"), "input", { value: "head" })
				yield* play.fire(Locator.testId("block-action-turn-heading2"), "press", press)
				expect(latest(play).find((b) => b.id === "b")?.type).toBe("heading2")
				yield* open(play as never, "a")
				yield* play.fire(Locator.testId("editor-search-actions"), "input", { value: "red" })
				yield* play.fire(Locator.testId("block-action-color-red"), "press", press)
				expect(latest(play).find((b) => b.id === "a")?.color).toBe("red")
				yield* open(play as never, "a")
				yield* play.fire(Locator.testId("editor-search-actions"), "input", { value: "zzz" })
				yield* play.expect(Locator.text("No results")).toHaveCount(1)
			}),
		))

	it("chooses a database above on Backspace before taking it away, as the web does", () =>
		run(
			Effect.gen(function* () {
				const blocks: ReadonlyArray<Block> = [
					{ id: "t", type: "paragraph", content: [{ text: "Tasks" }] },
					{ id: "db", type: "database", content: [], embed: { kind: "database", id: "tasks", title: "Tasks" } },
					{ id: "e", type: "paragraph", content: [] },
				]
				const play = yield* Play.make(Editor, { id: "page", label: "Page", blocks })
				yield* play.fire(Locator.testId("block-e"), "focus", {})
				yield* play.fire(Locator.testId("block-e"), "selectionChange", { selection: { start: 0, end: 0 } })
				yield* play.fire(Locator.testId("block-e"), "keyPress", { key: "Backspace" })
				// the empty line goes and the database stays, its actions open
				expect(latest(play).map((b) => b.id)).toEqual(["t", "db"])
				yield* play.fire(Locator.testId("block-action-delete"), "press", press)
				expect(latest(play).map((b) => b.id)).not.toContain("db")
			}),
		))

	it("nests on Tab and opens the block's actions on Escape", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Editor, { id: "page", label: "Page", blocks })
				yield* play.fire(Locator.testId("text-b"), "press", press)
				yield* play.fire(Locator.testId("block-b"), "focus", {})
				yield* play.fire(Locator.testId("block-b"), "keyPress", { key: "Tab" })
				expect(latest(play).find((b) => b.id === "b")?.indent).toBe(1)
				// the tab the field typed doesn't stay in the text
				yield* play.fire(Locator.testId("block-b"), "input", { value: "\tTwo" })
				expect(value(play, "b")).toBe("Two")
				yield* play.fire(Locator.testId("block-b"), "keyPress", { key: "Escape" })
				yield* play.expect(Locator.testId("block-action-duplicate")).toHaveCount(1)
			}),
		))
})

describe("a button block on native", () => {
	it("is drawn as a button, and a press puts its blocks under it and asks for its rows", () =>
		run(
			Effect.gen(function* () {
				const blocks: ReadonlyArray<Block> = [
					{
						id: "go",
						type: "button",
						content: [{ text: "Start standup" }],
						button: { steps: [{ kind: "insert", markdown: "- [ ] Blockers" }, { kind: "add", collection: "tasks", set: [] }] },
					},
				]
				const play = yield* Play.make(Editor, { id: "page", label: "Page", blocks })
				yield* play.expect(role("button", { name: "Start standup" })).toHaveCount(1)
				yield* play.fire(Locator.testId("button-go"), "press", press)
				expect(latest(play).map((b) => `${b.type}:${plainTextOf(b)}`)).toEqual(["button:Start standup", "todo:Blockers"])
				const asked = play.root.emitted.flatMap((e) => (e._tag === "RequestedPressButton" ? [e.steps] : []))
				expect(asked).toEqual([[{ kind: "add", collection: "tasks", set: [] }]])
			}),
		))
})

describe("editing a button's steps on native", () => {
	it("opens a new button's steps when '/' puts one in", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Editor, { id: "page", label: "Page", blocks: [{ id: "a", type: "paragraph", content: [{ text: "x" }] }] })
				yield* play.fire(Locator.testId("text-a"), "press", press)
				yield* play.fire(Locator.testId("block-a"), "input", { value: "/" })
				yield* play.fire(Locator.testId("editor-search"), "input", { value: "button" })
				yield* play.fire(role("button", { name: "Button, Runs its steps when pressed." }), "press", press)
				expect(latest(play).map((b) => b.type)).toContain("button")
				yield* play.expect(Locator.testId("button-label")).toHaveCount(1)
			}),
		))

	it("picks a database, a field and its value from lists pushed inside the one sheet", () =>
		run(
			Effect.gen(function* () {
				const blocks: ReadonlyArray<Block> = [{ id: "go", type: "button", content: [{ text: "Add task" }], button: { steps: [] } }]
				const status = { key: "status", label: "Status", kind: "select" as const, options: [{ value: "todo", label: "To do" }, { value: "doing", label: "Doing" }] }
				const buttonTargets = [
					{ id: "tasks", title: "Tasks", fields: [{ key: "title", label: "Name", kind: "text" as const }, status] },
					{ id: "bugs", title: "Bugs", fields: [status] },
				]
				const play = yield* Play.make(Editor, { id: "page", label: "Page", blocks, buttonTargets })
				const steps = () => latest(play).find((b) => b.id === "go")?.button?.steps
				yield* play.fire(Locator.testId("button-go"), "longPress", press)
				yield* play.fire(Locator.testId("button-go"), "pressOut", press)
				yield* Effect.sleep("200 millis")
				yield* play.fire(Locator.testId("block-action-button"), "press", press)
				yield* play.fire(Locator.testId("button-label"), "input", { value: "Add a bug" })
				expect(plainTextOf(latest(play)[0]!)).toBe("Add a bug")
				yield* play.fire(Locator.testId("button-add-row"), "press", press)
				expect(steps()).toEqual([{ kind: "add", collection: "tasks", set: [] }])
				// the database list is pushed over the steps, in the same sheet; a pick goes back
				yield* play.fire(Locator.testId("step-database-0"), "press", press)
				yield* play.expect(Locator.testId("step-0")).toHaveCount(0)
				yield* play.fire(Locator.testId("choice-bugs"), "press", press)
				expect(steps()).toEqual([{ kind: "add", collection: "bugs", set: [] }])
				// a field, then its value: two lists deep, and Back goes down one
				yield* play.fire(Locator.testId("step-add-set-0"), "press", press)
				yield* play.fire(Locator.testId("choice-status"), "press", press)
				yield* play.expect(Locator.testId("choice-v:doing")).toHaveCount(1)
				yield* play.fire(Locator.testId("button-back"), "press", press)
				yield* play.expect(Locator.testId("choice-status")).toHaveCount(1)
				yield* play.fire(Locator.testId("choice-status"), "press", press)
				yield* play.fire(Locator.testId("choice-v:doing"), "press", press)
				expect(steps()).toEqual([{ kind: "add", collection: "bugs", set: [{ key: "status", to: { kind: "value", value: "doing" } }] }])
				// every field is set, so there's no more to add; the set one opens its values to change
				yield* play.expect(Locator.testId("step-add-set-0")).toHaveCount(0)
				yield* play.fire(Locator.testId("step-set-0-0"), "press", press)
				yield* play.fire(Locator.testId("choice-v:todo"), "press", press)
				expect(steps()).toEqual([{ kind: "add", collection: "bugs", set: [{ key: "status", to: { kind: "value", value: "todo" } }] }])
				yield* play.fire(Locator.testId("button-add-insert"), "press", press)
				yield* play.fire(Locator.testId("step-markdown-1"), "input", { value: "- [ ] Repro" })
				yield* play.fire(Locator.testId("remove-set-0-0"), "press", press)
				yield* play.fire(Locator.testId("remove-step-0"), "press", press)
				expect(steps()).toEqual([{ kind: "insert", markdown: "- [ ] Repro" }])
			}),
		))

	it("sets the page's own fields when the page is a row", () =>
		run(
			Effect.gen(function* () {
				const blocks: ReadonlyArray<Block> = [{ id: "go", type: "button", content: [{ text: "Close" }], button: { steps: [] } }]
				const status = { key: "status", label: "Status", kind: "select" as const, options: [{ value: "open", label: "Open" }, { value: "done", label: "Done" }] }
				const play = yield* Play.make(Editor, { id: "page", label: "Page", blocks, buttonRow: { id: "tasks", title: "Tasks", fields: [status] } })
				const steps = () => latest(play).find((b) => b.id === "go")?.button?.steps
				yield* play.fire(Locator.testId("button-go"), "longPress", press)
				yield* play.fire(Locator.testId("button-go"), "pressOut", press)
				yield* Effect.sleep("200 millis")
				yield* play.fire(Locator.testId("block-action-button"), "press", press)
				// no databases on the page: only the row's own fields
				yield* play.expect(Locator.testId("button-add-row")).toHaveCount(0)
				yield* play.fire(Locator.testId("button-edit-page"), "press", press)
				yield* play.expect(Locator.testId("step-database-0")).toHaveCount(0)
				yield* play.fire(Locator.testId("step-add-set-0"), "press", press)
				yield* play.fire(Locator.testId("choice-status"), "press", press)
				yield* play.fire(Locator.testId("choice-v:done"), "press", press)
				expect(steps()).toEqual([{ kind: "edit", set: [{ key: "status", to: { kind: "value", value: "done" } }] }])
			}),
		))
})

describe("a table block on native", () => {
	it("keeps a cell's bold and links when it's written in", () =>
		run(
			Effect.gen(function* () {
				const blocks: ReadonlyArray<Block> = [{ id: "t", type: "table", content: [], table: { rows: [[[{ text: "Ship", marks: ["bold"] }, { text: " the " }, { text: "docs", href: "https://example.com" }]]] } }]
				const play = yield* Play.make(Editor, { id: "page", label: "Page", blocks })
				const field = (play.root.get(Locator.testId("cell-t-0-0")) as { readonly props?: { readonly value?: unknown } }).props?.value
				expect(field).toBe("**Ship** the [docs](https://example.com)")
				yield* play.fire(Locator.testId("cell-t-0-0"), "input", { value: "**Ship** the [docs](https://example.com) today" })
				expect(latest(play)[0]!.table!.rows[0]![0]).toEqual([{ text: "Ship", marks: ["bold"] }, { text: " the " }, { text: "docs", href: "https://example.com" }, { text: " today" }])
			}),
		))

	it("spreads a spreadsheet's cells pasted into a cell, growing the table", () =>
		run(
			Effect.gen(function* () {
				const blocks: ReadonlyArray<Block> = [{ id: "t", type: "table", content: [], table: { rows: [[[{ text: "Name" }], [{ text: "Due" }]], [[], []]] } }]
				const play = yield* Play.make(Editor, { id: "page", label: "Page", blocks })
				yield* play.fire(Locator.testId("cell-t-1-1"), "input", { value: "Fri\tdone\nMon\tlater" })
				const rows = latest(play)[0]!.table!.rows.map((r) => r.map((c) => plainTextOf({ id: "", type: "paragraph", content: c })))
				expect(rows).toEqual([
					["Name", "Due", ""],
					["", "Fri", "done"],
					["", "Mon", "later"],
				])
			}),
		))

	it("is put in from Insert with focus in its first cell, written cell by cell, and grows", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Editor, { id: "page", label: "Page", blocks: [{ id: "p", type: "paragraph", content: [{ text: "Owners" }] }] })
				yield* play.fire(Locator.testId("text-p"), "press", press)
				yield* play.fire(role("button", { name: "Insert" }), "press", press)
				yield* play.fire(role("button", { name: "Table, Rows and columns of text." }), "press", press)
				const table = latest(play).find((b) => b.type === "table")!
				expect(table.table).toMatchObject({ header: true })
				const first = play.root.get(Locator.testId(`cell-${table.id}-0-0`)) as { readonly props?: { readonly autoFocus?: unknown } }
				expect(first.props?.autoFocus).toBe(true)
				yield* play.fire(Locator.testId(`cell-${table.id}-0-0`), "input", { value: "Name" })
				yield* play.fire(Locator.testId(`cell-${table.id}-1-2`), "input", { value: "Ana" })
				yield* play.fire(Locator.testId(`add-row-${table.id}`), "press", press)
				yield* play.fire(Locator.testId(`add-column-${table.id}`), "press", press)
				const grown = latest(play).find((b) => b.type === "table")!
				expect(grown.table?.rows.map((r) => r.map((c) => plainTextOf({ id: "", type: "paragraph", content: c })))).toEqual([
					["Name", "", "", ""],
					["", "", "Ana", ""],
					["", "", "", ""],
					["", "", "", ""],
				])
				yield* play.expect(Locator.testId(`cell-${table.id}-3-3`)).toHaveCount(1)
				const shape = () => latest(play).find((b) => b.type === "table")!.table!.rows.map((r) => r.map((c) => plainTextOf({ id: "", type: "paragraph", content: c })))
				// the cell written in last: its column, then its row, can go
				yield* play.fire(Locator.testId(`cell-${table.id}-1-2`), "focus", {})
				yield* play.fire(Locator.testId(`delete-column-${table.id}`), "press", press)
				expect(shape()).toEqual([["Name", "", ""], ["", "", ""], ["", "", ""], ["", "", ""]])
				yield* play.fire(Locator.testId(`cell-${table.id}-0-0`), "focus", {})
				yield* play.fire(Locator.testId(`delete-row-${table.id}`), "press", press)
				expect(shape()).toEqual([["", "", ""], ["", "", ""], ["", "", ""]])
				// Backspace in a row with nothing written takes it away
				yield* play.fire(Locator.testId(`cell-${table.id}-2-0`), "keyPress", { key: "Backspace" })
				expect(shape()).toHaveLength(2)
			}),
		))
})

describe("files on a page", () => {
	const report: SampleFile = { name: "Q3 report.pdf", type: "application/pdf", size: 4 * 1024 * 1024, uri: "file:///tmp/Q3%20report.pdf" }
	const WithFiles = Editor.pipe(Component.provide(sampleFilePicker([report])))
	const page = { id: "page", label: "Page", blocks: [{ id: "p", type: "paragraph", content: [{ text: "Notes" }] }] as ReadonlyArray<Block>, files: true }

	it("picks a file from Insert: its card asks the app to upload it, shows how far it got, and Cancel takes it off", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(WithFiles, page)
				yield* play.fire(Locator.testId("text-p"), "press", press)
				yield* play.fire(role("button", { name: "Insert" }), "press", press)
				yield* play.fire(role("button", { name: "File, Upload a PDF or any other file." }), "press", press)
				yield* play.expect(Locator.text("Q3 report.pdf")).toExist()
				const card = latest(play).find((b) => b.type === "embed")!
				expect(card.embed).toMatchObject({ kind: "file", title: "Q3 report.pdf", detail: "4 MB", href: report.uri, uploading: true })
				const asked = play.root.emitted.filter((e) => (e as { readonly _tag: string })._tag === "RequestedUpload")
				expect(asked).toEqual([{ _tag: "RequestedUpload", id: "page", block: card.id, name: "Q3 report.pdf", size: report.size, type: "application/pdf", preview: report.uri }])
				play.root.setProps({ ...page, blocks: latest(play), uploads: [{ block: card.id, loaded: 1024 * 1024, size: report.size }] })
				yield* play.expect(Locator.text("1 MB of 4 MB")).toExist()
				yield* play.fire(Locator.testId(`cancel-${card.id}`), "press", press)
				expect(latest(play).some((b) => b.id === card.id)).toBe(false)
				expect(play.root.emitted.at(-1)).toEqual({ _tag: "RequestedCancelUpload", id: "page", block: card.id })
			}),
		))

	it("a stopped upload offers Retry, and a stored file opens", () =>
		run(
			Effect.gen(function* () {
				const blocks: ReadonlyArray<Block> = [
					{ id: "f", type: "embed", content: [], embed: { kind: "file", id: "f", title: "Q3 report.pdf", detail: "4 MB", href: report.uri, uploading: true } },
					{ id: "g", type: "embed", content: [], embed: { kind: "file", id: "g", title: "Budget.xlsx", detail: "1 MB", href: "https://files.example.com/budget.xlsx" } },
				]
				const play = yield* Play.make(WithFiles, { ...page, blocks, uploads: [{ block: "f", loaded: 0, size: report.size, failed: "You're offline" }] })
				yield* play.expect(Locator.text("You're offline")).toExist()
				yield* play.fire(Locator.testId("retry-f"), "press", press)
				expect(play.root.emitted.at(-1)).toEqual({ _tag: "RequestedRetryUpload", id: "page", block: "f" })
				yield* play.expect(Locator.testId("open-f")).toBeAbsent()
				yield* play.fire(Locator.testId("open-g"), "press", press)
				expect(play.root.emitted.at(-1)).toEqual({ _tag: "RequestedOpenLink", id: "page", href: "https://files.example.com/budget.xlsx" })
			}),
		))

	it("says why when the app has no picker", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Editor, page)
				yield* play.fire(Locator.testId("text-p"), "press", press)
				yield* play.fire(role("button", { name: "Insert" }), "press", press)
				yield* play.fire(role("button", { name: "Image, Upload or paste a picture." }), "press", press)
				yield* play.expect(Locator.text("Picking files isn't available on this device.")).toExist()
			}),
		))
})
