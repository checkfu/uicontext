import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { afterEach, describe, expect, it } from "vitest"
import { commands, userEvent } from "vitest/browser"
import { Block, plainText, tableRows, toMarkdown } from "../../src/Blocks.ts"
import { Editor } from "../../src/Editor.ts"
import { only } from "../../src/Emit.ts"
import { caretAtEnd, find, mount, until } from "./harness.ts"

// A table block from end to end: `/table` puts one in with the caret in its first cell; Tab and
// Enter go across and down, and past the end make a row; + adds a row and a column; the block menu
// turns the header row off; ArrowDown leaves for the line below.

const HostMessage = UiSchema.TaggedEnum({ Edited: { blocks: Schema.Array(Block) } })
const Host = Html.component({ name: "TableHost", model: Schema.Struct({ blocks: Schema.Array(Block) }), message: HostMessage }).make({
	init: () => ({ blocks: [{ id: "a", type: "paragraph", content: [{ text: "Owners" }] }] }),
	update: { Edited: ($, { blocks }) => $.evolve({ blocks }) },
	view: (h, model) =>
		h.div.attrs({ style: "padding: 32px 96px; max-width: 760px" }).children(
			Editor(h, {
				key: "doc",
				props: { id: "doc", label: "Page", blocks: model.blocks, commands: [{ id: "database", label: "Database", description: "A table of records.", group: "Databases", glyph: "▦", keywords: ["table"] }] },
				onEmit: only({ RequestedChange: ({ blocks }) => HostMessage.Edited({ blocks }) }),
			}),
			h.output.attrs({ id: "blocks" }).children(
				model.blocks
					.map((b) => (b.type === "table" ? `table${b.table?.header === true ? "+head" : ""}:${tableRows(b).map((r) => r.map((c) => plainText(c)).join(",")).join("/")}` : `${b.type}:${plainText(b.content)}`))
					.join(" | "),
			),
			h.output.attrs({ id: "markdown" }).children(toMarkdown(model.blocks)),
		),
})

let dispose = async () => {}
afterEach(() => dispose())

describe("table block", () => {
	it("is put in from /, written in cell by cell, grows, and is left by the arrows", async () => {
		const mounted = mount(Host, {}, { width: 1000, height: 700 })
		dispose = mounted.dispose
		const held = () => mounted.root.querySelector("#blocks")!.textContent ?? ""
		const editor = await find(mounted.root, '[contenteditable="true"]')
		editor.focus()
		caretAtEnd((await find(mounted.root, '[data-block="a"] [data-text]')) as Node)
		await userEvent.keyboard("{Enter}/table")
		// Table first, then the database, then the table of contents
		await find(document, '[role="option"]')
		const names = () => [...document.querySelectorAll('[role="option"]')].map((o) => o.getAttribute("aria-label") ?? o.textContent ?? "")
		await until(() => names().length === 3, `three items for "table": ${names().join(" ; ")}`)
		const options = names()
		// each option reads glyph, name, description
		expect(options.map((o) => /^\W*(Table of contents|Table|Database)/u.exec(o)?.[1])).toEqual(["Table", "Database", "Table of contents"])
		// typed in one go, before the pick lands: the text and the Tabs go where they were meant to
		const type = (text: string) => editor.dispatchEvent(new InputEvent("beforeinput", { inputType: "insertText", data: text, bubbles: true, cancelable: true }))
		const press = (key: string) => editor.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }))
		press("Enter")
		type("Name")
		press("Tab")
		type("Due")
		press("Tab")
		type("Note")
		await until(() => held().startsWith("paragraph:Owners | table+head:Name,Due,Note/,,/,, | paragraph:"), "a 3 by 3 table with a header row, written across")

		await userEvent.keyboard("{Tab}Ana{Enter}Sam")
		await until(() => held().includes("table+head:Name,Due,Note/Ana,,/Sam,,"), "Tab goes across, Enter goes down")
		// past the last cell, Tab makes a row
		await userEvent.keyboard("{Tab}{Tab}{Tab}Lee")
		await until(() => held().includes("table+head:Name,Due,Note/Ana,,/Sam,,/Lee,,"), "a fourth row")
		// Shift+Tab goes back; ArrowRight at a cell's end goes on to the next
		await userEvent.keyboard("{Shift>}{Tab}{/Shift}x{ArrowRight}y")
		await until(() => held().includes("/Sam,,x/yLee,,"), "Shift+Tab and ArrowRight across cells")

		// + beside the table adds a column, and the caret goes to it
		// the table is drawn again when its shape changes: look it up each time
		const block = () => mounted.root.querySelector<HTMLElement>('[data-type="table"]')!
		await commands.pointTo('[data-type="table"] [data-action="add-column"]', 6, 0, 0, true)
		await until(() => held().includes("table+head:Name,Due,Note,/"), "a fourth column")
		await until(() => document.activeElement?.matches('[data-cell][data-column="3"]') === true, "the caret is in the new column")
		await userEvent.keyboard("Done")
		await until(() => held().includes("/yLee,,,Done"), "written in the new column, in the row the caret was in")
		await commands.pointTo('[data-type="table"] [data-action="add-row"]', 6, 0, 0, true)
		await until(() => held().split("/").length === 5, "a fifth row")
		expect(block().querySelectorAll("th").length).toBe(4)

		// Markdown carries it
		expect(mounted.root.querySelector("#markdown")!.textContent).toContain("| Name | Due | Note |")

		// undo takes back the row: the platform's own modifier, Control off a Mac
		const mod = /Mac|iPhone|iPad/u.test(navigator.platform) ? "Meta" : "Control"
		await userEvent.keyboard(`{${mod}>}z{/${mod}}`)
		await until(() => held().split("/").length === 4, "undo takes the row back")

		// ArrowDown from the last row goes to the line below the table
		await userEvent.keyboard("{ArrowDown}{ArrowDown}{ArrowDown}{ArrowDown}{ArrowDown}below")
		await until(() => held().endsWith("| paragraph:below"), "the line below the table")
		// and ArrowUp from there goes back into its last row
		await userEvent.keyboard("{Home}{ArrowUp}!")
		await until(() => held().includes("/Lee!,,,") || /\/[^/]*!/u.test(held()), "back in the last row")
		// the block menu turns the header row off
		await commands.pointTo('[data-type="table"] [data-cell][data-row="1"]', 4)
		await commands.pointTo("[data-block-handle] button", 4, 0, 0, true)
		const item = async (label: string) => {
			const look = () => [...document.querySelectorAll<HTMLElement>('[role^="menuitem"]')].find((el) => el.textContent?.includes(label))
			await until(() => look() !== undefined, label)
			return look()!
		}
		await userEvent.click(await item("Remove the header row"))
		await until(() => held().includes("table:Name"), "the header row is off")
		expect(block().querySelectorAll("th").length).toBe(0)
		await commands.pointTo("[data-block-handle] button", 4, 0, 0, true)
		await userEvent.click(await item("Add a header row"))
		await until(() => held().includes("table+head:Name"), "and on again")
		// a cell's ⋯ opens beside the cell, and acts on its row and column
		const trigger = "#editor-doc-cell-menu button"
		await commands.pointTo('[data-type="table"] [data-cell][data-row="1"][data-column="1"]', 4, 0, 0, true)
		await until(() => document.querySelector("#editor-doc-cell-menu")?.hasAttribute("data-visible") === true, "the cell's menu shows")
		const cellBox = () => document.querySelector('[data-type="table"] [data-cell][data-row="1"][data-column="1"]')!.parentElement!.getBoundingClientRect()
		const dots = document.querySelector(trigger)!.getBoundingClientRect()
		expect(Math.abs(dots.right - (cellBox().right - 4))).toBeLessThan(2)
		expect(Math.abs(dots.top - (cellBox().top + 4))).toBeLessThan(2)
		const columns = () => (held().split("table+head:")[1] ?? "").split("/")[0]!.split(",").length
		const rows = () => (held().split("table+head:")[1] ?? "").split(" | ")[0]!.split("/").length
		const before = columns()
		const tall = rows()
		await commands.pointTo(trigger, 4, 0, 0, true)
		const insertLeft = await item("Insert column left")
		// the menu hangs from the ⋯, not from the block's gutter
		const popup = insertLeft.closest('[role="menu"]')!.getBoundingClientRect()
		const at = document.querySelector(trigger)!.getBoundingClientRect()
		expect(Math.abs(popup.right - at.right)).toBeLessThan(2)
		expect(popup.top).toBeGreaterThan(at.bottom - 1)
		expect(popup.top - at.bottom).toBeLessThan(12)
		const labels = [...document.querySelectorAll('[role^="menuitem"]')].map((el) => el.textContent?.trim())
		expect(labels).toEqual(["Insert row above", "Insert row below", "Insert column left", "Insert column right", "Delete row", "Delete column", "Header row"])
		await userEvent.click(insertLeft)
		await until(() => columns() === before + 1, "a column on the cell's left")
		// the caret goes to the new cell
		await until(() => document.activeElement?.matches('[data-cell][data-row="1"][data-column="1"]') === true, "the caret is in the new column")
		expect(held().split("table+head:")[1]!.split("/")[0]!.split(",")[1]).toBe("")
		await userEvent.keyboard("L")
		await until(() => held().includes("table+head:Name,,Due,Note,/Ana,L,"), "written in the new left column")
		await commands.pointTo(trigger, 4, 0, 0, true)
		await userEvent.click(await item("Insert row below"))
		await until(() => rows() === tall + 1, "a row under the cell")
		await until(() => document.activeElement?.matches('[data-cell][data-row="2"][data-column="1"]') === true, "the caret is in the new row")
		// Mod+/ in a cell opens the same menu, on its first item
		await userEvent.keyboard(`{${mod}>}/{/${mod}}`)
		await until(() => document.activeElement?.textContent?.trim() === "Insert row above", "Mod+/ lands on the first item")
		await userEvent.keyboard("{Escape}")
		await until(() => document.activeElement?.matches('[data-cell][data-row="2"][data-column="1"]') === true, "Escape goes back to the cell")
		await commands.pointTo(trigger, 4, 0, 0, true)
		await userEvent.click(await item("Delete row"))
		await until(() => rows() === tall, "the new row is gone")
		await commands.pointTo('[data-type="table"] [data-cell][data-row="1"][data-column="1"]', 4, 0, 0, true)
		await commands.pointTo(trigger, 4, 0, 0, true)
		await userEvent.click(await item("Delete column"))
		await until(() => columns() === before && held().includes("table+head:Name,Due"), "the new column is gone")
		await commands.pointTo('[data-type="table"] [data-cell][data-row="1"][data-column="1"]', 4, 0, 0, true)
		await commands.pointTo(trigger, 4, 0, 0, true)
		await userEvent.click(await item("Header row"))
		await until(() => held().includes("table:Name"), "the header row is off from the cell's menu")
		await commands.pointTo(trigger, 4, 0, 0, true)
		await userEvent.click(await item("Header row"))
		await until(() => held().includes("table+head:Name"), "and on again")
		// Backspace in a row with nothing written takes it away, and the caret goes up a row
		const last = mounted.root.querySelectorAll<HTMLElement>('[data-type="table"] tr').length - 1
		await commands.pointTo(`[data-type="table"] [data-cell][data-row="${last}"][data-column="0"]`, 4, 0, 0, true)
		await userEvent.keyboard("{End}{Enter}")
		await until(() => rows() === tall + 1, "an empty row")
		await userEvent.keyboard("{Backspace}")
		await until(() => rows() === tall, "Backspace takes the empty row away")
		await userEvent.keyboard("?")
		await until(() => held().includes("?"), "the caret is in the row above")

	})

	it("spreads a spreadsheet's cells pasted into a cell, growing the table", async () => {
		const mounted = mount(Host, {}, { width: 1000, height: 700 })
		dispose = mounted.dispose
		const held = () => mounted.root.querySelector("#blocks")!.textContent ?? ""
		const editor = await find(mounted.root, '[contenteditable="true"]')
		editor.focus()
		caretAtEnd((await find(mounted.root, '[data-block="a"] [data-text]')) as Node)
		await userEvent.keyboard("{Enter}/table")
		await find(document, '[role="option"]')
		await userEvent.keyboard("{Enter}")
		await until(() => held().includes("table+head:,,/,,/,,"), "a 3 by 3 table")
		await userEvent.keyboard("{Tab}{Tab}{Tab}{Tab}")
		await until(() => document.activeElement?.matches('[data-cell][data-row="1"][data-column="1"]') === true, "in the middle cell")
		const data = new DataTransfer()
		data.setData("text/plain", "1\t2\t3\n4\t\t6\n7\t8\t9\n")
		document.activeElement!.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }))
		await until(() => held().includes("table+head:,,,/,1,2,3/,4,,6/,7,8,9 |"), `spread from the cell, a row and a column more: ${held()}`)
		// the caret ends in the last pasted cell
		await until(() => document.activeElement?.matches('[data-cell][data-row="3"][data-column="3"]') === true, "in the last pasted cell")
		await userEvent.keyboard("!")
		await until(() => held().includes("7,8,9! |"), "written after it")
	})

	it("takes no room below for its + row: it shows over the line below on hover", async () => {
		const mounted = mount(Host, {}, { width: 1000, height: 700 })
		dispose = mounted.dispose
		const editor = await find(mounted.root, '[contenteditable="true"]')
		editor.focus()
		caretAtEnd((await find(mounted.root, '[data-block="a"] [data-text]')) as Node)
		await userEvent.keyboard("{Enter}/table")
		await find(document, '[role="option"]')
		await userEvent.keyboard("{Enter}")
		const block = await find(mounted.root, '[data-type="table"]')
		await until(() => block.querySelector("table") !== null, "a table")
		const below = block.getBoundingClientRect().bottom - block.querySelector("table")!.getBoundingClientRect().bottom
		expect(below).toBeLessThanOrEqual(6)
		// away from the table, the + doesn't catch presses meant for the line below
		await commands.pointTo('[data-block="a"]', 4)
		const add = block.querySelector<HTMLElement>('[data-action="add-row"]')!
		const middle = () => {
			const box = add.getBoundingClientRect()
			return document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)
		}
		expect(add.contains(middle())).toBe(false)
		await commands.pointTo('[data-type="table"] [data-cell][data-row="2"][data-column="1"]', 4)
		await until(() => add.contains(middle()) && getComputedStyle(add).opacity === "1", "the + shows over the table's foot")
	})
})
