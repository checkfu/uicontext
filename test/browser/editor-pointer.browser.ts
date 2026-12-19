import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { afterEach, describe, expect, it } from "vitest"
import { commands, userEvent } from "vitest/browser"
import { Block, plainText } from "../../src/Blocks.ts"
import { Editor } from "../../src/Editor.ts"
import { only } from "../../src/Emit.ts"
import { find, mount, until } from "./harness.ts"

// Clicks in the text, as the browser makes them. A triple-click picks a line's own words, so typing
// over it leaves the line after, and the toolbar opens for it; a double-click past a line's end is a
// caret. The selection toolbar sits below the selection, so the line above stays clear to read and
// to press, and hides the moment a press lands in the text. The block handle fits a page's 56px margin.

const line = (id: string, text: string): Block => ({ id, type: "paragraph", content: [{ text }] })
const start: ReadonlyArray<Block> = [line("a", "Alpha line of words"), line("b", "Bravo line of words"), line("c", "Charlie line of words")]

const HostMessage = UiSchema.TaggedEnum({ Edited: { blocks: Schema.Array(Block) } })

/** A page's column with `padding`, holding an editor that keeps what it's given. */
const host = (padding: string) =>
	Html.component({ name: "ClicksHost", model: Schema.Struct({ blocks: Schema.Array(Block) }), message: HostMessage }).make({
		init: () => ({ blocks: start }),
		update: { Edited: ($, { blocks }) => $.evolve({ blocks }) },
		view: (h, model) =>
			h.div.attrs({ "data-page": "", style: `padding: ${padding}; max-width: 760px` }).children(
				Editor(h, {
					key: "doc",
					props: { id: "doc", label: "Page", blocks: model.blocks },
					onEmit: only({ RequestedChange: ({ blocks }) => HostMessage.Edited({ blocks }) }),
				}),
				// what the app holds: each block's type and text
				h.output.children(model.blocks.map((b) => `${b.type}:${plainText(b.content)}`).join(" | ")),
			),
	})

let dispose = async () => {}
afterEach(async () => {
	await dispose()
	dispose = async () => {}
})

/** The text of block `id`, drawn again after each edit: looked up each time. */
const text = (root: ParentNode, id: string) => root.querySelector<HTMLElement>(`[data-block="${id}"] [data-text]`)!
/** On the first word of the line, a third of the way down it. */
const firstWord = { position: { x: 24, y: 10 } }
const toolbar = () => document.querySelector<HTMLElement>('[role="toolbar"]')
const toolbarShown = () => {
	const bar = toolbar()
	return bar !== null && bar.matches(":popover-open") && bar.checkVisibility({ visibilityProperty: true })
}

describe("clicks in the editor's text", () => {
	it("a triple-click picks the line's own words: the toolbar opens for them, and typing over it leaves the line after", async () => {
		const mounted = mount(host("32px 120px"), {}, { width: 1000 })
		dispose = mounted.dispose
		const held = () => mounted.root.querySelector("output")!.textContent ?? ""
		await find(mounted.root, '[data-block="c"] [data-text]')
		await userEvent.tripleClick(text(mounted.root, "a"), firstWord)
		await until(toolbarShown, "the toolbar opens after the triple-click")
		expect(window.getSelection()?.toString()).toBe("Alpha line of words")
		await userEvent.keyboard("New")
		await until(
			() => held() === "paragraph:New | paragraph:Bravo line of words | paragraph:Charlie line of words",
			`typing over the line leaves the others: ${held()}`,
		)
	})

	it("a double-click past a line's end places a caret, and typing goes at the line's end", async () => {
		const mounted = mount(host("32px 120px"), {}, { width: 1000 })
		dispose = mounted.dispose
		const held = () => mounted.root.querySelector("output")!.textContent ?? ""
		const first = await find<HTMLElement>(mounted.root, '[data-block="a"] [data-text]')
		const box = first.getBoundingClientRect()
		// in the blank space after the last word, still on the line
		await userEvent.dblClick(first, { position: { x: box.width - 40, y: box.height / 2 } })
		expect(window.getSelection()?.isCollapsed).toBe(true)
		await userEvent.keyboard("!")
		await until(() => held() === "paragraph:Alpha line of words! | paragraph:Bravo line of words | paragraph:Charlie line of words", `typing lands at the line's end: ${held()}`)
	})

	it("shows the toolbar below the selection, so the line above stays clear to press", async () => {
		const mounted = mount(host("32px 120px"), {}, { width: 1000 })
		dispose = mounted.dispose
		await find(mounted.root, '[data-block="c"] [data-text]')
		await userEvent.dblClick(text(mounted.root, "b"), firstWord)
		await until(toolbarShown, "the toolbar shows for the selected word")
		const bar = toolbar()!.getBoundingClientRect()
		const second = text(mounted.root, "b").getBoundingClientRect()
		expect(bar.top).toBeGreaterThanOrEqual(second.bottom)
		// a double-click on the word above, where the toolbar used to sit, reaches it
		await userEvent.dblClick(text(mounted.root, "a"), firstWord)
		await until(() => window.getSelection()?.toString() === "Alpha", "the word above is selected")
		await until(toolbarShown, "the toolbar shows again, below")
		expect(toolbar()!.getBoundingClientRect().top).toBeGreaterThanOrEqual(text(mounted.root, "a").getBoundingClientRect().bottom)
	})

	it("marks the selection as it is now when Mod+B comes before the frame that reads it", async () => {
		const mounted = mount(host("32px 120px"), {}, { width: 1000 })
		dispose = mounted.dispose
		const editor = await find<HTMLElement>(mounted.root, '[role="textbox"][contenteditable="true"]')
		// an earlier selection, read and shown: what the editor holds until the frame after a new one
		await userEvent.dblClick(text(mounted.root, "a"), firstWord)
		await until(toolbarShown, "the first selection is read")
		// the key arrives in the moment the browser says the selection changed, before the frame that
		// reads it: pressed from a listener registered after the editor's own
		const word = text(mounted.root, "b").firstChild!
		const range = document.createRange()
		range.setStart(word, 0)
		range.setEnd(word, 5)
		const mac = /Mac|iPhone|iPad/u.test(navigator.platform)
		const pressed = Promise.withResolvers<void>()
		const onChange = () => {
			if (window.getSelection()?.toString() !== "Bravo") return
			document.removeEventListener("selectionchange", onChange)
			editor.dispatchEvent(new KeyboardEvent("keydown", { key: "b", metaKey: mac, ctrlKey: !mac, bubbles: true, cancelable: true }))
			pressed.resolve()
		}
		document.addEventListener("selectionchange", onChange)
		window.getSelection()!.removeAllRanges()
		window.getSelection()!.addRange(range)
		await pressed.promise
		await until(() => editor.querySelector('[data-block="b"] strong')?.textContent === "Bravo", "the new selection is the one marked")
		expect(editor.querySelector('[data-block="a"] strong')).toBeNull()
	})

	it("goes above a selection on the first line when the editor's own margin holds it", async () => {
		const mounted = mount(host("32px 120px"), {}, { width: 1000 })
		dispose = mounted.dispose
		const editor = await find<HTMLElement>(mounted.root, '[role="textbox"][contenteditable="true"]')
		// a page that gives its editor room above the first line
		editor.style.paddingTop = "120px"
		await userEvent.dblClick(text(mounted.root, "a"), firstWord)
		await until(toolbarShown, "the toolbar shows")
		const bar = toolbar()!.getBoundingClientRect()
		expect(bar.bottom).toBeLessThanOrEqual(text(mounted.root, "a").getBoundingClientRect().top)
		expect(bar.top).toBeGreaterThanOrEqual(editor.getBoundingClientRect().top)
	})

	it("hides the toolbar the moment a press lands in the text, and shows it again for the next selection", async () => {
		const mounted = mount(host("32px 120px"), {}, { width: 1000 })
		dispose = mounted.dispose
		await find(mounted.root, '[data-block="c"] [data-text]')
		await userEvent.dblClick(text(mounted.root, "a"), firstWord)
		await until(toolbarShown, "the toolbar shows")
		// the pointer goes onto another line and presses: the toolbar is gone before the press lifts
		await commands.pointTo('[data-block="c"] [data-text]', 1)
		await commands.press(true)
		expect(toolbarShown()).toBe(false)
		await commands.press(false)
		await userEvent.dblClick(text(mounted.root, "c"), firstWord)
		await until(toolbarShown, "the toolbar shows again for the new selection")
	})
})

describe("the block handle", () => {
	it("fits a page's 56px margin, a clear gap off the text", async () => {
		const mounted = mount(host("32px 56px"), {}, { width: 900 })
		dispose = mounted.dispose
		await find(mounted.root, '[data-block="a"] [data-text]')
		await commands.pointTo('[data-block="a"] [data-text]', 4)
		const gutter = () => document.querySelector<HTMLElement>("[id$='-gutter']")
		await until(() => gutter()?.hasAttribute("data-visible") === true, "the gutter shows")
		const page = mounted.root.querySelector<HTMLElement>("[data-page]")!.getBoundingClientRect()
		expect(gutter()!.getBoundingClientRect().left).toBeGreaterThanOrEqual(page.left)
		const grip = document.querySelector("[data-block-handle] button")!.getBoundingClientRect()
		expect(text(mounted.root, "a").getBoundingClientRect().left - grip.right).toBeGreaterThanOrEqual(3)
	})
})
