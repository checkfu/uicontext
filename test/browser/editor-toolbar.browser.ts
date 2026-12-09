import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { afterEach, describe, expect, it } from "vitest"
import { commands, page, userEvent } from "vitest/browser"
import { Block } from "../../src/Blocks.ts"
import { Editor } from "../../src/Editor.ts"
import { only } from "../../src/Emit.ts"
import { find, mount, until } from "./harness.ts"

// The selection toolbar, in order: the app's AI action, Turn into, the marks, Link, Color and the
// app's other actions. Color paints the selected text or behind it. The "/" hint shows only on the
// empty line the caret is in, and a page's empty body is quiet until then.

const HostMessage = UiSchema.TaggedEnum({ Edited: { blocks: Schema.Array(Block) } })
const host = (start: ReadonlyArray<Block>) =>
	Html.component({ name: "ToolbarHost", model: Schema.Struct({ blocks: Schema.Array(Block) }), message: HostMessage }).make({
		init: () => ({ blocks: start }),
		update: { Edited: ($, { blocks }) => $.evolve({ blocks }) },
		view: (h, model) =>
			h.div.attrs({ style: "padding: 32px 120px; max-width: 760px" }).children(
				Editor(h, {
					key: "doc",
					props: {
						id: "doc",
						label: "Page",
						blocks: model.blocks,
						emptyPlaceholder: "Write something",
						actions: [
							{ id: "ask", label: "Ask AI", agent: true, icon: "spark" },
							{ id: "comment", label: "Comment", icon: "chat" },
						],
					},
					onEmit: only({ RequestedChange: ({ blocks }) => HostMessage.Edited({ blocks }) }),
				}),
				h.output.children(JSON.stringify(model.blocks.map((b) => [b.type, b.content]))),
			),
	})

let dispose = async () => {}
afterEach(async () => {
	await dispose()
	await page.viewport(1200, 800)
})

const selectWord = (text: Element, word: string) => {
	const walker = document.createTreeWalker(text, NodeFilter.SHOW_TEXT)
	let node = walker.nextNode()!
	while (!node.nodeValue!.includes(word)) node = walker.nextNode()!
	const at = node.nodeValue!.indexOf(word)
	const range = document.createRange()
	range.setStart(node, at)
	range.setEnd(node, at + word.length)
	const sel = document.getSelection()!
	sel.removeAllRanges()
	sel.addRange(range)
}

describe("the selection toolbar", () => {
	it("lists Turn into, the marks, Link, Color and Comment, and colors the selected text", async () => {
		const mounted = mount(host([{ id: "a", type: "paragraph", content: [{ text: "Alpha bravo charlie" }] }]), {}, { width: 1000 })
		dispose = mounted.dispose
		const held = () => mounted.root.querySelector("output")!.textContent ?? ""
		await find(mounted.root, '[data-block="a"] [data-text]')
		// the line is drawn again after each edit: look it up each time
		const text = () => mounted.root.querySelector('[data-block="a"] [data-text]')!
		;(mounted.root.querySelector('[contenteditable="true"]') as HTMLElement).focus()
		selectWord(text(), "bravo")
		const toolbar = await find(mounted.root, '[role="toolbar"]')
		await until(() => toolbar.checkVisibility(), "the toolbar shows")
		const names = [...toolbar.querySelectorAll<HTMLElement>("button, select")].map((el) => el.getAttribute("aria-label") ?? el.textContent)
		expect(names).toEqual(["Ask AI", "Turn into", "Bold", "Italic", "Underline", "Strikethrough", "Code", "Link", "Color", "Comment"])

		// Color › Red paints "bravo" red; the toolbar's A shows it
		await commands.pointTo('[role="toolbar"] button[aria-label="Color"]', 4, 0, 0, true)
		const red = await find(document, '[role="menuitemradio"]:not([aria-checked="true"])')
		const reds = [...document.querySelectorAll<HTMLElement>('[role="menuitemradio"]')].filter((el) => el.textContent === "Red")
		expect(reds.length).toBe(2)
		expect(red).not.toBeNull()
		await userEvent.click(reds[0]!)
		await until(() => held().includes('{"text":"bravo","color":"red"}'), "bravo is red")
		await until(() => text().querySelector('[data-color="red"]')?.textContent === "bravo", "the page draws it red")

		// and Background › Yellow puts a color behind it, keeping the red
		selectWord(text(), "bravo")
		await commands.pointTo('[role="toolbar"] button[aria-label="Color"]', 4, 0, 0, true)
		await until(() => document.querySelectorAll('[role="menuitemradio"]').length > 0, "the menu opens")
		const yellow = [...document.querySelectorAll<HTMLElement>('[role="menuitemradio"]')].filter((el) => el.textContent === "Yellow")[1]!
		await userEvent.click(yellow)
		await until(() => held().includes('{"text":"bravo","color":"red","highlight":"yellow"}'), "bravo has yellow behind it")

		// typing inside the colored word keeps its color
		const node = text().querySelector('[data-color="red"]')!.firstChild!
		const sel = document.getSelection()!
		sel.collapse(node, 2)
		await userEvent.keyboard("x")
		await until(() => held().includes('{"text":"brxavo","color":"red","highlight":"yellow"}'), "typed text takes the color")
	})

	it("shows Mixed across block types, and turns every one of them", async () => {
		const mounted = mount(
			host([
				{ id: "a", type: "heading2", content: [{ text: "Plan" }] },
				{ id: "b", type: "paragraph", content: [{ text: "First step" }] },
				{ id: "c", type: "todo", content: [{ text: "Second step" }] },
			]),
			{},
			{ width: 1000 },
		)
		dispose = mounted.dispose
		const held = () => mounted.root.querySelector("output")!.textContent ?? ""
		await find(mounted.root, '[data-block="c"] [data-text]')
		;(mounted.root.querySelector('[contenteditable="true"]') as HTMLElement).focus()
		const first = mounted.root.querySelector('[data-block="a"] [data-text]')!.firstChild!
		const last = mounted.root.querySelector('[data-block="c"] [data-text]')!.firstChild!
		const range = document.createRange()
		range.setStart(first, 1)
		range.setEnd(last, 3)
		document.getSelection()!.removeAllRanges()
		document.getSelection()!.addRange(range)
		const toolbar = await find(mounted.root, '[role="toolbar"]')
		await until(() => toolbar.checkVisibility(), "the toolbar shows")
		const turn = toolbar.querySelector("select")!
		expect(turn.value).toBe("")
		expect(turn.selectedOptions[0]!.textContent).toBe("Mixed")
		await userEvent.selectOptions(turn, "bulleted")
		await until(() => held() === JSON.stringify([["bulleted", [{ text: "Plan" }]], ["bulleted", [{ text: "First step" }]], ["bulleted", [{ text: "Second step" }]]]), "all three are bulleted")
		await until(() => turn.value === "bulleted", "the select names the one type now shared")
	})

	it("fits every button on a phone, with icons for Link and the app's actions", async () => {
		await page.viewport(390, 800)
		const mounted = mount(host([{ id: "a", type: "heading2", content: [{ text: "Alpha bravo charlie" }] }]), {}, { width: 390 })
		dispose = mounted.dispose
		const text = await find(mounted.root, '[data-block="a"] [data-text]')
		;(mounted.root.querySelector('[contenteditable="true"]') as HTMLElement).focus()
		selectWord(text, "bravo")
		const toolbar = await find(mounted.root, '[role="toolbar"]')
		await until(() => toolbar.checkVisibility(), "the toolbar shows")
		// a font a little wider than this machine's, as on other systems: the row still fits
		toolbar.querySelector("select")!.style.letterSpacing = "2px"
		// nothing waits behind the faded edge: the row doesn't scroll, and Comment is in full view
		const row = toolbar.firstElementChild as HTMLElement
		expect(row.scrollWidth).toBeLessThanOrEqual(row.clientWidth)
		const comment = toolbar.querySelector<HTMLElement>('button[aria-label="Comment"]')!.getBoundingClientRect()
		expect(comment.right).toBeLessThanOrEqual(toolbar.getBoundingClientRect().right - 4)
		expect(comment.width).toBeLessThan(40)
		// every button still has a target a finger can hit
		for (const el of row.querySelectorAll<HTMLElement>("button, select")) expect(el.getBoundingClientRect().width).toBeGreaterThanOrEqual(24)
	})

	it("hints at / only on the empty line the caret is in, and leaves an empty page quiet until then", async () => {
		const mounted = mount(host([{ id: "e", type: "paragraph", content: [] }]), {}, { width: 1000 })
		dispose = mounted.dispose
		const line = await find(mounted.root, '[data-block="e"] [data-text]')
		expect(line.hasAttribute("data-placeholder")).toBe(false)
		await commands.pointTo('[data-block="e"] [data-text]', 2, 0, 0, true)
		await until(() => line.getAttribute("data-placeholder") === "Write something", "the empty page speaks once the caret is in it")
		await userEvent.keyboard("Hi{Enter}")
		const second = () => mounted.root.querySelectorAll<HTMLElement>("[data-block] [data-text]")[1]
		await until(() => second()?.getAttribute("data-placeholder") === "Press '/' for commands", "the new line hints at /")
		await userEvent.keyboard("{ArrowUp}")
		await until(() => !second()!.hasAttribute("data-placeholder"), "the hint leaves with the caret")
	})
})
