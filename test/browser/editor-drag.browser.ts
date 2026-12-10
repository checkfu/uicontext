import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { afterEach, describe, expect, it } from "vitest"
import { commands, userEvent } from "vitest/browser"
import { Block, plainText } from "../../src/Blocks.ts"
import { Editor } from "../../src/Editor.ts"
import { only } from "../../src/Emit.ts"
import { caretAtEnd, find, mount, until } from "./harness.ts"

// Moving blocks in a real browser, with real pointer events: the handle drags a block (or every
// chosen block) to where the line shows, across nests it under a toggle, Mod+Shift+arrows move it,
// and a rectangle dragged from the margin chooses blocks.

const HostMessage = UiSchema.TaggedEnum({ Edited: { blocks: Schema.Array(Block) } })
const start: ReadonlyArray<Block> = [
	{ id: "a", type: "paragraph", content: [{ text: "Alpha" }] },
	{ id: "b", type: "paragraph", content: [{ text: "Bravo" }] },
	{ id: "c", type: "paragraph", content: [{ text: "Charlie" }] },
	{ id: "t", type: "toggle", content: [{ text: "Details" }] },
	{ id: "d", type: "paragraph", content: [{ text: "Delta" }] },
]
const Host = Html.component({ name: "DragHost", model: Schema.Struct({ blocks: Schema.Array(Block) }), message: HostMessage }).make({
	init: () => ({ blocks: start }),
	update: { Edited: ($, { blocks }) => $.evolve({ blocks }) },
	view: (h, model) =>
		h.div.attrs({ style: "position: relative; padding: 24px 96px" }).children(
			// a spot in the page's left margin, where a rectangle can start
			h.span.attrs({ "data-margin": "", style: "position: absolute; left: 12px; top: 20px; width: 8px; height: 8px" }),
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
					RequestedPressButton: () => undefined,
					RequestedMoveBlocks: () => undefined,
					RequestedCancelUpload: () => undefined,
					RequestedRetryUpload: () => undefined,
				},
			}),
			// what the app holds: each block's text, and its depth when nested
			h.output.children(model.blocks.map((b) => `${plainText(b.content)}${(b.indent ?? 0) > 0 ? `>${b.indent}` : ""}`).join(" | ")),
		),
})

let dispose = async () => {}
afterEach(() => dispose())

const box = (root: ParentNode, id: string) => root.querySelector(`[data-block="${id}"]`)!.getBoundingClientRect()

/** Hovers a block and marks its handle for `dragBy`; returns where the handle is. */
const handleOf = async (root: ParentNode, id: string) => {
	for (const old of Array.from(document.querySelectorAll("[data-test-handle]"))) old.removeAttribute("data-test-handle")
	// the block redraws after a drop; wait for its line
	await userEvent.hover(await find(root, `[data-block="${id}"] [data-text]`))
	const handle = await find(document, "[data-block-handle] button")
	handle.setAttribute("data-test-handle", "")
	return handle.getBoundingClientRect()
}
const center = (r: DOMRect) => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 })

describe("moving blocks", () => {
	it("drags a block by its handle to where the line shows", async () => {
		const mounted = mount(Host, {}, { width: 900 })
		dispose = mounted.dispose
		const held = () => mounted.root.querySelector("output")!.textContent ?? ""
		await find(mounted.root, `[data-block="d"]`)
		// "Alpha" goes below "Charlie": dropped on the top part of "Details"
		const from = center(await handleOf(mounted.root, "a"))
		const target = box(mounted.root, "t")
		await commands.dragBy("[data-test-handle]", 0, target.top + 4 - from.y, 80)
		await until(() => held() === "Bravo | Charlie | Alpha | Details | Delta", "Alpha moved below Charlie")
		// the line and the lifted copy are gone once it lands
		expect(document.querySelector<HTMLElement>("[id$='-drop']")?.style.display).toBe("none")
	})

	it("nests a block under a toggle when dragged across, and steps it out when dragged back", async () => {
		const mounted = mount(Host, {}, { width: 900 })
		dispose = mounted.dispose
		const held = () => mounted.root.querySelector("output")!.textContent ?? ""
		await find(mounted.root, `[data-block="d"]`)
		// "Delta" sits right under "Details": dragging it across nests it in the toggle
		await handleOf(mounted.root, "d")
		// across, staying on its own line
		await commands.dragBy("[data-test-handle]", 48, -4, 80)
		await until(() => held() === "Alpha | Bravo | Charlie | Details | Delta>1", "Delta is inside the toggle")
		await handleOf(mounted.root, "d")
		await commands.dragBy("[data-test-handle]", -48, -4, 80)
		await until(() => held() === "Alpha | Bravo | Charlie | Details | Delta", "Delta is out of the toggle")
	})

	it("nests only a whole step across, only under a block that holds blocks, and shows the depth before letting go", async () => {
		const link = (id: string, label: string): Block => ({ id, type: "bulleted", content: [{ text: label, mention: { kind: "page", id, label, icon: "📘" } }] })
		const Links = Html.component({ name: "LinksHost", model: Schema.Struct({ blocks: Schema.Array(Block) }), message: HostMessage }).make({
			init: () => ({ blocks: [link("l1", "Handbook"), link("l2", "Time off"), { id: "n", type: "paragraph", content: [{ text: "Notes" }] }, { id: "m", type: "paragraph", content: [{ text: "More" }] }] }),
			update: { Edited: ($, { blocks }) => $.evolve({ blocks }) },
			view: (h, model) =>
				h.div.attrs({ style: "padding: 24px 96px" }).children(
					Editor(h, { key: "doc", props: { id: "doc", label: "Page", blocks: model.blocks }, onEmit: only({ RequestedChange: ({ blocks }) => HostMessage.Edited({ blocks }) }) }),
					h.output.children(model.blocks.map((b) => `${plainText(b.content)}${(b.indent ?? 0) > 0 ? `>${b.indent}` : ""}`).join(" | ")),
				),
		})
		const mounted = mount(Links, {}, { width: 900 })
		dispose = mounted.dispose
		const held = () => mounted.root.querySelector("output")!.textContent ?? ""
		await find(mounted.root, `[data-block="m"]`)
		const line = () => document.querySelector<HTMLElement>("[id$='-drop']")!
		const step = 1.625 * parseFloat(getComputedStyle(mounted.root.querySelector("[contenteditable=true]")!).fontSize)
		// the line shows a drop a level deeper than the block (none shows where nothing would change)
		const steppedIn = (id: string) => line().style.display !== "none" && line().getBoundingClientRect().left > box(mounted.root, id).left + step / 2
		// a page link dragged well across stays beside the link above it: the line doesn't step in
		await commands.pointTo(`[data-block="l2"] [data-text]`, 3)
		await commands.pointTo("[data-block-handle] button", 3)
		await commands.press(true)
		await commands.pointTo("[data-block-handle] button", 8, 60, -2)
		await new Promise((r) => setTimeout(r, 100))
		expect(steppedIn("l2")).toBe(false)
		await commands.press(false)
		await new Promise((r) => setTimeout(r, 150))
		expect(held()).toBe("Handbook | Time off | Notes | More")
		// under a paragraph, half a step across is a drift: no nesting
		await commands.pointTo(`[data-block="m"] [data-text]`, 3)
		await commands.pointTo("[data-block-handle] button", 3)
		await commands.press(true)
		await commands.pointTo("[data-block-handle] button", 8, step * 0.7, -2)
		await new Promise((r) => setTimeout(r, 100))
		expect(steppedIn("m")).toBe(false)
		// a whole step across: the line steps in one level before the drop, and the drop nests it
		await commands.pointTo("[data-block-handle] button", 8, step * 1.2, -2)
		await until(() => Math.abs(line().getBoundingClientRect().left - (box(mounted.root, "m").left + step)) < 2, "the line steps in a level")
		await commands.press(false)
		await until(() => held() === "Handbook | Time off | Notes | More>1", "More is nested under Notes")
	})

	it("drags every chosen block at once", async () => {
		const mounted = mount(Host, {}, { width: 900 })
		dispose = mounted.dispose
		const held = () => mounted.root.querySelector("output")!.textContent ?? ""
		await find(mounted.root, `[data-block="d"]`)
		// Escape chooses "Alpha", Shift+ArrowDown adds "Bravo"
		const editor = mounted.root.querySelector<HTMLElement>("[contenteditable=true]")!
		editor.focus()
		caretAtEnd(mounted.root.querySelector(`[data-block="a"] [data-text]`)!)
		await userEvent.keyboard("{Escape}{Shift>}{ArrowDown}{/Shift}")
		await until(() => mounted.root.querySelectorAll("[data-block][data-selected]").length === 2, "two blocks are chosen")
		const from = center(await handleOf(mounted.root, "a"))
		const target = box(mounted.root, "d")
		await commands.dragBy("[data-test-handle]", 0, target.bottom + 10 - from.y, 80)
		await until(() => held() === "Charlie | Details | Delta | Alpha | Bravo", "both moved to the end")
	})

	it("moves the block with Mod+Shift+arrows, and undoes the move", async () => {
		const mounted = mount(Host, {}, { width: 900 })
		dispose = mounted.dispose
		const held = () => mounted.root.querySelector("output")!.textContent ?? ""
		const mod = /Mac/u.test(navigator.platform) ? "Meta" : "Control"
		const editor = (await find(mounted.root, "[contenteditable=true]")) as HTMLElement
		editor.focus()
		caretAtEnd(mounted.root.querySelector(`[data-block="c"] [data-text]`)!)
		await userEvent.keyboard(`{${mod}>}{Shift>}{ArrowUp}{/Shift}{/${mod}}`)
		await until(() => held() === "Alpha | Charlie | Bravo | Details | Delta", "Charlie moved up")
		await userEvent.keyboard(`{${mod}>}{Shift>}{ArrowDown}{ArrowDown}{/Shift}{/${mod}}`)
		await until(() => held() === "Alpha | Bravo | Details | Charlie | Delta", "Charlie moved down twice")
		await userEvent.keyboard(`{${mod}>}z{/${mod}}`)
		await until(() => held() === "Alpha | Bravo | Charlie | Details | Delta", "undo puts it back")
	})

	it("chooses the blocks a rectangle from the margin crosses", async () => {
		const mounted = mount(Host, {}, { width: 900 })
		dispose = mounted.dispose
		await find(mounted.root, `[data-block="d"]`)
		const spot = center(mounted.root.querySelector("[data-margin]")!.getBoundingClientRect())
		const bravo = box(mounted.root, "b")
		await commands.dragBy("[data-margin]", 120, bravo.top + bravo.height / 2 - spot.y, 80)
		const chosen = () => Array.from(mounted.root.querySelectorAll<HTMLElement>("[data-block][data-selected]"), (e) => e.dataset.block).join()
		await until(() => chosen() === "a,b", "Alpha and Bravo are chosen")
		// Backspace deletes what the rectangle chose
		await userEvent.keyboard("{Backspace}")
		await until(() => (mounted.root.querySelector("output")!.textContent ?? "") === "Charlie | Details | Delta", "both deleted")
	})
})
