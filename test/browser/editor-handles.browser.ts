import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { afterEach, describe, expect, it } from "vitest"
import { commands, userEvent } from "vitest/browser"
import { Block, plainText } from "../../src/Blocks.ts"
import { Editor } from "../../src/Editor.ts"
import { find, mount, until } from "./harness.ts"

// The gutter's "+" and handle belong to the block level with the pointer, across the editor's whole
// width: a real pointer moving from a block's text onto either, slowly or in one flick, finds it
// there and can click it.

const HostMessage = UiSchema.TaggedEnum({ Edited: { blocks: Schema.Array(Block) } })
const start: ReadonlyArray<Block> = [
	{ id: "h", type: "heading1", content: [{ text: "Launch plan" }] },
	{ id: "a", type: "paragraph", content: [{ text: "Alpha line of text" }] },
	{ id: "b", type: "paragraph", content: [{ text: "Bravo line of text" }] },
]
const Host = Html.component({ name: "HandlesHost", model: Schema.Struct({ blocks: Schema.Array(Block) }), message: HostMessage }).make({
	init: () => ({ blocks: start }),
	update: { Edited: ($, { blocks }) => $.evolve({ blocks }) },
	view: (h, model) =>
		// a page's column: the text in the middle, the gutter in its left margin
		h.div.attrs({ style: "padding: 32px 120px; max-width: 760px" }).children(
			Editor(h, {
				key: "doc",
				props: { id: "doc", label: "Page", blocks: model.blocks },
				onEmit: { RequestedChange: ({ blocks }) => HostMessage.Edited({ blocks }) } as never,
			}),
			h.output.children(model.blocks.map((b) => plainText(b.content) || "·").join(" | ")),
		),
})

let dispose = async () => {}
afterEach(() => dispose())

const gutterShown = () => {
	const g = document.querySelector<HTMLElement>("[id$='-gutter']")
	return g !== null && g.hasAttribute("data-visible") && getComputedStyle(g).pointerEvents !== "none"
}
const menuOpen = () => document.querySelector('[data-block-handle] button[aria-expanded="true"]') !== null
describe("the gutter's handles", () => {
	for (const [speed, steps] of [["slowly", 120], ["in one flick", 1]] as const) {
		it(`stay while the pointer moves ${speed} from the text onto + and the handle`, async () => {
			const mounted = mount(Host, {}, { width: 1000 })
			dispose = mounted.dispose
			const held = () => mounted.root.querySelector("output")!.textContent ?? ""
			await find(mounted.root, `[data-block="b"] [data-text]`)

			// over Bravo's text, then left onto its handle: the menu opens for Bravo
			await commands.pointTo(`[data-block="b"] [data-text]`, 4)
			await until(gutterShown, "the gutter shows beside Bravo")
			await commands.pointTo("[data-block-handle] button", steps)
			expect(gutterShown()).toBe(true)
			await commands.pointTo("[data-block-handle] button", 1, 0, 0, true)
			await until(menuOpen, "the block menu opens")
			await until(() => mounted.root.querySelector('[data-block="b"][data-selected]') !== null, "Bravo is chosen")
			await userEvent.keyboard("{Escape}")
			await until(() => !menuOpen(), "the menu closes")

			// over the heading's text, then left onto +: a line goes in below the heading
			await commands.pointTo(`[data-block="h"] [data-text]`, 4)
			await until(gutterShown, "the gutter shows beside the heading")
			await commands.pointTo("[data-block-add]", steps)
			expect(gutterShown()).toBe(true)
			await commands.pointTo("[data-block-add]", 1, 0, 0, true)
			await until(() => held().startsWith("Launch plan | · |") || held().startsWith("Launch plan | / |"), "a new line is under the heading")
		})
	}

	it("sit on a heading's first line, not the middle of its box", async () => {
		const mounted = mount(Host, {}, { width: 1000 })
		dispose = mounted.dispose
		await find(mounted.root, `[data-block="h"] [data-text]`)
		await commands.pointTo(`[data-block="h"] [data-text]`, 4)
		await until(gutterShown, "the gutter shows")
		const g = document.querySelector<HTMLElement>("[id$='-gutter']")!.getBoundingClientRect()
		const line = document.querySelector(`[data-block="h"] [data-text]`)!.getBoundingClientRect()
		expect(Math.abs(g.top + g.height / 2 - (line.top + Math.min(line.height, parseFloat(getComputedStyle(document.querySelector(`[data-block="h"] [data-text]`)!).lineHeight)) / 2))).toBeLessThan(4)
	})
})
