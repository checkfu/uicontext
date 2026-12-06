import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { afterEach, describe, expect, it } from "vitest"
import { DataGrid } from "../../src/DataGrid.ts"
import { find, mount, until } from "./harness.ts"

// A cell that can't be edited says why: the reason is the cell's description, so a screen reader
// reads it on focus, and it shows as a tip under the cell while the cell has focus, by keyboard or touch.

const Host = Html.component({ name: "LockHost", model: Schema.Struct({}), message: Schema.Never }).make({
	init: () => ({}),
	update: {},
	view: (h) =>
		h.div.attrs({ style: "height: 400px; display: flex; flex-direction: column" }).children(
			DataGrid(h, {
				props: {
					label: "Invoices",
					title: { label: "Invoice", editable: true },
					records: [
						{ id: "i1", title: "INV-1", values: { amount: 120 }, cells: { amount: { locked: "Paid invoices can't change." } } },
						{ id: "i2", title: "INV-2", values: { amount: 80 } },
					],
					fields: [{ key: "amount", label: "Amount", kind: "number" }],
				},
				onEmit: {
					RequestedEdit: () => undefined,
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

describe("Data Grid lock reasons", () => {
	it("describes a locked cell and shows the reason while it has focus", async () => {
		const mounted = mount(Host, {})
		dispose = mounted.dispose
		const locked = await find(mounted.root, 'tbody tr:nth-child(1) [aria-colindex="3"]')
		const open = await find(mounted.root, 'tbody tr:nth-child(2) [aria-colindex="3"]')
		expect(locked.getAttribute("aria-readonly")).toBe("true")
		expect(locked.hasAttribute("title")).toBe(false)
		expect(open.hasAttribute("aria-describedby")).toBe(false)
		const reason = document.getElementById(locked.getAttribute("aria-describedby") ?? "")
		expect(reason?.textContent).toBe("Paid invoices can't change.")
		expect(locked.contains(reason)).toBe(true)
		// hidden until the cell has focus
		expect(reason!.getBoundingClientRect().height).toBe(0)
		locked.focus()
		await until(() => reason!.getBoundingClientRect().height > 0, "the reason shows under the focused cell")
		const tip = reason!.getBoundingClientRect()
		const cell = locked.getBoundingClientRect()
		expect(tip.top).toBeGreaterThanOrEqual(cell.bottom - 1)
		// not cut off by the cell, which clips its own text
		expect(tip.width).toBeGreaterThan(cell.width / 2)
		open.focus()
		await until(() => reason!.getBoundingClientRect().height === 0, "the reason hides when focus moves on")
	})
})
