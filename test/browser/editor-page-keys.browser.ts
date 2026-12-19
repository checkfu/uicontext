import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { afterEach, describe, expect, it } from "vitest"
import { userEvent } from "vitest/browser"
import { Block, paragraph } from "../../src/Blocks.ts"
import { Editor } from "../../src/Editor.ts"
import { only } from "../../src/Emit.ts"
import { caretAtEnd, find, mount, until } from "./harness.ts"

// Keys the page should have, from two places the editor keeps to itself: a table cell, and the page
// after a second Escape (nothing chosen, no caret). A key held with Cmd or Ctrl that the place
// doesn't use, and a function key, goes on to the page's own handlers (search, reload, find, F6).
// A key typed there stays the editor's, so the page's single-key shortcuts never hear it.

const table: Block = {
	id: "t",
	type: "table",
	content: [],
	table: { header: true, rows: [[[{ text: "Name" }], [{ text: "Owner" }]], [[{ text: "Launch" }], [{ text: "Maya" }]]] },
}
const HostMessage = UiSchema.TaggedEnum({ Edited: { blocks: Schema.Array(Block) } })
const Host = Html.component({ name: "KeysHost", model: Schema.Struct({ blocks: Schema.Array(Block) }), message: HostMessage }).make({
	init: () => ({ blocks: [paragraph("b1", "Start"), table] }),
	update: { Edited: ($, { blocks }) => $.evolve({ blocks }) },
	view: (h, model) =>
		h.div.children(
			Editor(h, { key: "doc", props: { id: "doc", label: "Page", blocks: model.blocks }, onEmit: only({ RequestedChange: ({ blocks }) => HostMessage.Edited({ blocks }) }) }),
		),
})

let dispose = async () => {}
afterEach(async () => {
	await dispose()
	dispose = async () => {}
})

const mod = /Mac|iPhone|iPad/u.test(navigator.platform) ? "Meta" : "Control"

/** What the page's own handler hears, as a document listener gets it after the editor: a key pressed with Cmd or Ctrl, and whether the editor claimed it. Bare modifier keys don't count. */
const pageHears = () => {
	const heard: Array<{ key: string; held: boolean; prevented: boolean }> = []
	const listen = (event: KeyboardEvent) => {
		if (event.key !== "Meta" && event.key !== "Control" && event.key !== "Shift" && event.key !== "Alt") {
			heard.push({ key: event.key, held: event.metaKey || event.ctrlKey, prevented: event.defaultPrevented })
		}
	}
	document.addEventListener("keydown", listen)
	return { heard, stop: () => document.removeEventListener("keydown", listen) }
}

describe("keys the page should have", () => {
	it("in a table cell, a key held with Cmd or Ctrl, or a function key, goes on to the page; a typed key stays the cell's", async () => {
		const mounted = mount(Host, {})
		dispose = mounted.dispose
		const page = pageHears()
		// the cell is drawn again after an undo: looked up each time
		const cell = () => mounted.root.querySelector<HTMLElement>('[data-cell][data-row="1"][data-column="0"]')!
		await userEvent.click(cell())
		expect(cell().textContent).toBe("Launch")
		await userEvent.keyboard("{End}")
		// typed: a plain letter goes into the cell and no further
		await userEvent.keyboard("c")
		await until(() => cell().textContent === "Launchc", "the letter lands in the cell")
		expect(page.heard).toEqual([])
		// the cell's own Mod keys stay its: undo takes the letter out
		await userEvent.keyboard(`{${mod}>}z{/${mod}}`)
		await until(() => cell().textContent === "Launch", "undo reaches the cell")
		expect(page.heard).toEqual([])
		// the page's keys go on, unclaimed by the editor
		await userEvent.keyboard(`{${mod}>}k{/${mod}}`)
		await userEvent.keyboard("{F6}")
		expect(page.heard).toEqual([
			{ key: "k", held: true, prevented: false },
			{ key: "F6", held: false, prevented: false },
		])
		page.stop()
	})

	it("after a second Escape, a key held with Cmd or Ctrl, or a function key, goes on to the page; a plain key still does nothing", async () => {
		const mounted = mount(Host, {})
		dispose = mounted.dispose
		const editor = await find<HTMLElement>(mounted.root, '[role="textbox"][contenteditable="true"]')
		editor.focus()
		caretAtEnd(editor)
		await userEvent.keyboard("{Escape}")
		await until(() => editor.querySelector("[data-selected]") !== null, "the line is chosen")
		await userEvent.keyboard("{Escape}")
		await until(() => editor.querySelector("[data-selected]") === null, "nothing is chosen and no caret is left")
		const page = pageHears()
		await userEvent.keyboard(`{${mod}>}k{/${mod}}`)
		await userEvent.keyboard("{F6}")
		expect(page.heard).toEqual([
			{ key: "k", held: true, prevented: false },
			{ key: "F6", held: false, prevented: false },
		])
		// a plain letter has nowhere to go, and Mod+A chooses every block: the editor keeps both
		await userEvent.keyboard("c")
		expect(page.heard.at(-1)).toEqual({ key: "c", held: false, prevented: true })
		expect(editor.querySelector('[data-block="b1"]')!.textContent).toBe("Start")
		await userEvent.keyboard(`{${mod}>}a{/${mod}}`)
		expect(page.heard.at(-1)).toEqual({ key: "a", held: true, prevented: true })
		await until(() => editor.querySelectorAll("[data-selected]").length === 2, "every block is chosen")
		page.stop()
	})
})
