import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { afterEach, describe, expect, it } from "vitest"
import { commands, userEvent } from "vitest/browser"
import { Block, plainText } from "../../src/Blocks.ts"
import { Editor } from "../../src/Editor.ts"
import { BlocksView } from "../../src/EditorBlocks.ts"
import { caretAtEnd, find, mount, until } from "./harness.ts"

// Columns in a real browser: a run of blocks with a column sits side by side, in the editor and
// read-only; Enter stays in its column, a drag moves a block into another column, and the `/` menu
// puts columns in.

const HostMessage = UiSchema.TaggedEnum({ Edited: { blocks: Schema.Array(Block) } })
const start: ReadonlyArray<Block> = [
	{ id: "t", type: "paragraph", content: [{ text: "Above" }] },
	{ id: "l1", type: "paragraph", content: [{ text: "Left one" }], column: 0 },
	{ id: "l2", type: "paragraph", content: [{ text: "Left two" }], column: 0 },
	{ id: "r1", type: "paragraph", content: [{ text: "Right one" }], column: 1 },
	{ id: "z", type: "paragraph", content: [{ text: "Below" }] },
]
const Host = Html.component({ name: "ColumnsHost", model: Schema.Struct({ blocks: Schema.Array(Block) }), message: HostMessage }).make({
	init: () => ({ blocks: start }),
	update: { Edited: ($, { blocks }) => $.evolve({ blocks }) },
	view: (h, model) =>
		h.div.attrs({ style: "padding-left: 64px" }).children(
			h.section.attrs({ id: "live" }).children(
				Editor(h, {
					key: "doc",
					props: { id: "doc", label: "Page", blocks: model.blocks },
					onEmit: {
						RequestedChange: ({ blocks }) => HostMessage.Edited({ blocks }),
						RequestedPickCommand: () => undefined,
						RequestedQueryMention: () => undefined,
						RequestedAction: () => undefined,
						RequestedOpenLink: () => undefined,
						RequestedOpenMention: () => undefined,
						RequestedOpenComment: () => undefined,
						Blurred: () => undefined,
						RequestedUpload: () => undefined,
						RequestedMoveBlocks: () => undefined,
					},
				}),
			),
			h.section.attrs({ id: "read" }).children(BlocksView(h, { blocks: start, label: "Read-only page" })),
			// what the app holds: each block's text and column
			h.output.children(model.blocks.map((b) => `${plainText(b.content)}${b.column === undefined ? "" : `@${b.column}`}`).join(" | ")),
		),
})

let dispose = async () => {}
afterEach(() => dispose())

const left = (root: ParentNode, sel: string) => root.querySelector(sel)!.getBoundingClientRect()

describe("columns", () => {
	it("sit side by side, keep Enter in a column, and take a dragged block", async () => {
		const mounted = mount(Host, {}, { width: 900 })
		dispose = mounted.dispose
		const held = () => mounted.root.querySelector("output")!.textContent ?? ""
		await find(mounted.root, `#live [data-block="r1"]`)
		for (const where of ["#live", "#read"]) {
			const l1 = left(mounted.root, `${where} [data-block="l1"]`)
			const l2 = left(mounted.root, `${where} [data-block="l2"]`)
			const r1 = left(mounted.root, `${where} [data-block="r1"]`)
			const below = left(mounted.root, `${where} [data-block="z"]`)
			expect(r1.left).toBeGreaterThan(l1.right - 1)
			expect(Math.abs(r1.top - l1.top)).toBeLessThan(4)
			expect(l2.top).toBeGreaterThan(l1.top)
			expect(below.top).toBeGreaterThanOrEqual(l2.bottom)
		}

		// Enter at the end of the right column's line makes a new line in that column
		const editor = mounted.root.querySelector<HTMLElement>("#live [contenteditable=true]")!
		editor.focus()
		caretAtEnd((await find(mounted.root, `#live [data-block="r1"] [data-text]`)) as Node)
		await userEvent.keyboard("{Enter}Right two")
		await until(() => held() === "Above | Left one@0 | Left two@0 | Right one@1 | Right two@1 | Below", "the new line is in the right column")
		const two = Array.from(mounted.root.querySelectorAll<HTMLElement>("#live [data-block]")).find((e) => e.textContent === "Right two")!
		expect(two.getBoundingClientRect().left).toBeGreaterThan(left(mounted.root, `#live [data-block="l1"]`).right - 1)

		// Backspace at the start of the right column doesn't pull it into the left one
		caretAtEnd(mounted.root.querySelector(`#live [data-block="r1"] [data-text]`)!)
		await userEvent.keyboard("{Home}{Backspace}")
		await new Promise((r) => setTimeout(r, 100))
		expect(held()).toBe("Above | Left one@0 | Left two@0 | Right one@1 | Right two@1 | Below")

		// drag "Left two" by its handle into the right column, above "Right one"
		await userEvent.hover(mounted.root.querySelector(`#live [data-block="l2"] [data-text]`)!)
		const handle = await find(document, "[data-block-handle] button")
		const from = handle.getBoundingClientRect()
		const target = left(mounted.root, `#live [data-block="r1"]`)
		handle.setAttribute("data-test-handle", "")
		await commands.dragBy("[data-test-handle]", target.left + 20 - (from.left + from.width / 2), target.top + 3 - (from.top + from.height / 2), 50)
		await until(() => held() === "Above | Left one@0 | Left two@1 | Right one@1 | Right two@1 | Below", "the block moved into the right column")
	})

	it("puts in 2 columns from the / menu", async () => {
		const mounted = mount(Host, {}, { width: 900 })
		dispose = mounted.dispose
		const held = () => mounted.root.querySelector("output")!.textContent ?? ""
		const editor = mounted.root.querySelector<HTMLElement>("#live [contenteditable=true]") ?? (await find(mounted.root, "#live [contenteditable=true]"))
		editor.focus()
		caretAtEnd((await find(mounted.root, `#live [data-block="z"] [data-text]`)) as Node)
		await userEvent.keyboard("{Enter}/2 col")
		await find(document, '[role="option"]')
		await userEvent.keyboard("{Enter}")
		await userEvent.keyboard("First")
		await until(() => held().endsWith("Below | First@0 | @1 | "), "two columns with a line below")
	})
})
