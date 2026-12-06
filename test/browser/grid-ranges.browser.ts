import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { afterEach, describe, expect, it } from "vitest"
import { userEvent } from "vitest/browser"
import { Outcome } from "../../src/domain/Outcome.ts"
import { Item, type Property, Value } from "../../src/Property.ts"
import { DataGrid } from "../../src/DataGrid.ts"
import { find, mount, until } from "./harness.ts"

// A pretend app that accepts every edit, so edits, pastes, fills and undo show in the cells. The
// textarea beside the grid is where a test puts text on the real clipboard: select it, copy.

const deals: ReadonlyArray<Item> = [
	{ id: "d1", title: "Northwind renewal", values: { amount: 1200, stage: "lead", notes: "Renewal call booked", region: "emea" } },
	{ id: "d2", title: "Halcyon pilot", values: { amount: 800, stage: "lead", notes: "", region: "amer" } },
	{ id: "d3", title: "Bluebird expansion", values: { amount: 450, stage: "won", notes: "", region: "amer" } },
	{ id: "d4", title: "Juniper add-on", values: { amount: 300, stage: "lead", notes: "", region: "apac" } },
]

const fields: ReadonlyArray<Property> = [
	{ key: "amount", label: "Amount", kind: "number" },
	{
		key: "stage",
		label: "Stage",
		kind: "select",
		options: [
			{ value: "lead", label: "Lead", tone: "gray" },
			{ value: "won", label: "Won", tone: "green" },
		],
	},
	{ key: "notes", label: "Notes", kind: "text" },
	{
		key: "region",
		label: "Region",
		kind: "select",
		options: [
			{ value: "emea", label: "Europe and Africa", tone: "blue" },
			{ value: "amer", label: "Americas", tone: "orange" },
			{ value: "apac", label: "Asia Pacific", tone: "purple" },
		],
	},
]

const HostMessage = UiSchema.TaggedEnum({
	Edited: { request: Schema.String, item: Schema.String, key: Schema.String, value: Value },
})
const Host = Html.component({
	name: "RangeHost",
	model: Schema.Struct({ records: Schema.Array(Item), outcomes: Schema.Array(Outcome) }),
	message: HostMessage,
}).make({
	init: () => ({ records: deals, outcomes: [] }),
	update: {
		Edited: ($, { request, item, key, value }) =>
			$.evolve({
				records: (records) => records.map((r) => (r.id === item ? { ...r, values: { ...r.values, [key]: value } } : r)),
				outcomes: (o) => [...o, { _tag: "Accepted", request }],
			}),
	},
	view: (h, model) =>
		h.div.children(
			h.textarea.attrs({ id: "clip", "aria-label": "Clipboard source" }),
			DataGrid(h, {
				props: {
					label: "Deals",
					records: model.records,
					fields,
					title: { label: "Deal", width: 260 },
					view: { widths: { amount: 140, stage: 160, notes: 260, region: 220 } },
					outcomes: model.outcomes,
				},
				onEmit: {
					RequestedEdit: (edit) => HostMessage.Edited(edit),
					RequestedOpen: () => undefined,
					RequestedAction: () => undefined,
					RequestedCreate: () => undefined,
					RequestedView: () => undefined,
					RequestedReorder: () => undefined,
					RequestedCellAction: () => undefined,
					RequestedAddColumn: () => undefined,
					RequestedColumnAction: () => undefined,
					Selected: () => undefined,
				},
			}),
		),
})

let dispose = async () => {}
afterEach(() => dispose())

const amountCell = (root: HTMLElement, row: number) =>
	root.querySelector<HTMLElement>(`tbody tr:nth-child(${row}) td[aria-colindex="3"]`)!
const amounts = (root: HTMLElement) =>
	[...root.querySelectorAll('tbody td[aria-colindex="3"]')].map((td) => td.textContent?.trim()).join("|")

/** Puts text on the real clipboard: select it in the textarea and copy. */
const copyText = async (root: HTMLElement, text: string) => {
	const area = root.querySelector<HTMLTextAreaElement>("#clip")!
	area.value = text
	area.focus()
	area.select()
	await userEvent.copy()
}

const start = async (width = 700) => {
	const mounted = mount(Host, {}, { width })
	dispose = mounted.dispose
	await find(mounted.root, 'table[role="grid"]')
	return mounted.root
}

describe("Data Grid editing in the browser", () => {
	it("types a value, Enter saves and moves down; Mod+Z on the cell puts the old value back, Mod+Shift+Z again", async () => {
		const root = await start()
		await userEvent.click(amountCell(root, 1))
		await userEvent.keyboard("5{Enter}")
		await until(() => amounts(root).startsWith("5|"), "the typed value shows")
		// Enter moved focus down a row, out of the editor
		expect(document.activeElement).toBe(amountCell(root, 2))
		expect(root.querySelector("td input:not([type=checkbox])")).toBeNull()
		// a second click on the saved cell doesn't open a text editor, so Mod+Z reaches the grid
		await userEvent.click(amountCell(root, 1))
		await userEvent.click(amountCell(root, 1))
		await userEvent.keyboard("{Control>}z{/Control}")
		await until(() => amounts(root).startsWith("1,200|"), "undo restores 1,200, not an empty cell")
		await userEvent.keyboard("{Control>}{Shift>}z{/Shift}{/Control}")
		await until(() => amounts(root).startsWith("5|"), "redo writes 5 again")
		// an editor opened with nothing typed hands Mod+Z to the grid too
		await userEvent.dblClick(amountCell(root, 2))
		await until(() => root.querySelector("td input") !== null, "the editor opens")
		await userEvent.keyboard("{Control>}z{/Control}")
		await until(() => amounts(root).startsWith("1,200|"), "undo from an untouched editor")
	})

	it("pastes one value into one cell and a block into a column, and undoes the block at once", async () => {
		const root = await start()
		await copyText(root, "8")
		amountCell(root, 2).focus()
		await userEvent.paste()
		await until(() => amounts(root) === "1,200|8|450|300", "one value pasted into one cell")
		await copyText(root, "1\n2\n3\n")
		amountCell(root, 2).focus()
		await userEvent.paste()
		await until(() => amounts(root) === "1,200|1|2|3", "a block pasted down the column")
		await userEvent.keyboard("{Control>}z{/Control}")
		await until(() => amounts(root) === "1,200|8|450|300", "one undo takes the whole paste back")
	})

	it("keeps a cell's value when a paste can't go in, says why, and applies the rest", async () => {
		const root = await start()
		await copyText(root, "not a number")
		amountCell(root, 1).focus()
		await userEvent.paste()
		await until(() => root.textContent?.includes("Amount takes a number.") === true, "the grid says why")
		expect(amounts(root)).toBe("1,200|800|450|300")
		await copyText(root, "7\nlots\n6")
		amountCell(root, 1).focus()
		await userEvent.paste()
		await until(() => amounts(root) === "7|800|6|300", "the valid cells change")
		expect(root.textContent).toContain("Halcyon pilot kept its amount.")
	})

	it("stretches a range with Shift+Arrow after an edit, fills it, and undoes the fill", async () => {
		const root = await start()
		await userEvent.click(amountCell(root, 1))
		await userEvent.keyboard("900{Enter}")
		await until(() => amounts(root).startsWith("900|"), "saved")
		await userEvent.keyboard("{ArrowUp}{Shift>}{ArrowDown}{ArrowDown}{/Shift}")
		await until(() => root.textContent?.includes("3 cells") === true, "the footer counts the range")
		await userEvent.keyboard("{Control>}d{/Control}")
		await until(() => amounts(root) === "900|900|900|300", "fill down")
		await userEvent.keyboard("{Control>}z{/Control}")
		await until(() => amounts(root) === "900|800|450|300", "undo the fill")
		await userEvent.keyboard("{Escape}")
		expect(root.textContent).not.toContain("3 cells")
	})

	it("keeps the frozen title over the columns that scroll beneath it, up to its edge", async () => {
		const root = await start(560)
		const viewport = root.querySelector<HTMLElement>('table[role="grid"]')!.parentElement!
		viewport.scrollBy({ left: 150, behavior: "instant" })
		await new Promise((resolve) => setTimeout(resolve, 300))
		for (const row of [1, 2, 3]) {
			const title = root.querySelector<HTMLElement>(`tbody tr:nth-child(${row}) [role="rowheader"]`)!
			const box = title.getBoundingClientRect()
			// every point of the title, its last pixel included, is the title's: nothing shows through
			for (const x of [box.left + 4, box.left + box.width / 2, box.right - 1]) {
				const hit = document.elementFromPoint(x, box.top + box.height / 2)
				expect(title.contains(hit)).toBe(true)
			}
		}
	})
})
