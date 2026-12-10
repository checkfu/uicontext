import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { afterEach, describe, expect, it } from "vitest"
import { DataGrid } from "../../src/DataGrid.ts"
import { find, mount, until, frames } from "./harness.ts"

const HostMessage = UiSchema.TaggedEnum({ ToggledPanel: {} })
const records = Array.from({ length: 400 }, (_, i) => ({ id: `r${i}`, title: `Record ${i + 1}`, values: { stage: "draft" } }))
const Host = Html.component({
	name: "Host",
	model: Schema.Struct({ panel: Schema.Boolean }),
	message: HostMessage,
}).make({
	init: () => ({ panel: false }),
	update: { ToggledPanel: ($) => $.evolve({ panel: (open) => !open }) },
	view: (h, model) => {
		const grid = DataGrid(h, {
			props: {
				label: "Records",
				title: { label: "Name", editable: true },
				records,
				fields: [{ key: "stage", label: "Stage", kind: "text" }],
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
		})
		return h.div.children(
			h.button.attrs({ type: "button" }).on("click", HostMessage.ToggledPanel()).children("Panel"),
			// opening a side panel wraps the grid in a new parent, so its element moves
			model.panel
				? h.div
						.attrs({ style: "display: flex; min-width: 0" })
						.children(
							h.div.attrs({ style: "flex-grow: 1; min-width: 0" }).children(h.div.attrs({ style: stage }).children(grid)),
							h.aside.attrs({ style: "width: 240px; height: 500px" }).children("Assistant"),
						)
				: h.div.attrs({ style: stage }).children(grid),
		)
	},
})

let dispose = async () => {}
afterEach(() => dispose())

const stage = "position: relative; display: flex; flex-direction: column; min-width: 0; height: 500px; overflow: hidden"
const rows = (root: HTMLElement) => root.querySelectorAll("tbody tr").length
/** rows drawn inside the grid's scroll box, not only somewhere in its DOM */
const visibleRows = (root: HTMLElement) => {
	const viewport = root.querySelector('table[role="grid"]')!.parentElement!.getBoundingClientRect()
	return Array.from(root.querySelectorAll("tbody tr")).filter((row) => {
		const box = row.getBoundingClientRect()
		return box.height > 0 && box.bottom > viewport.top + 40 && box.top < viewport.bottom
	}).length
}
// a moved grid re-measures over the next frames; rows that would vanish have vanished by then
const settle = () => frames(3)

describe("Data Grid moved to a new parent", () => {
	it("keeps its rows when a side panel opens and closes beside it", async () => {
		const mounted = mount(Host, {}, { width: 1000, height: 600 })
		dispose = mounted.dispose
		await find(mounted.root, 'table[role="grid"]')
		await until(() => rows(mounted.root) > 5, "rows render")
		// scrolled well down, where only the rows near the fold are drawn
		const viewport = mounted.root.querySelector('table[role="grid"]')!.parentElement!
		viewport.scrollTop = 200 * 32
		await until(() => mounted.root.querySelector("tbody")?.textContent?.includes("Record 200") === true, "scrolled rows render")
		const toggle = await find<HTMLButtonElement>(mounted.root, "button")
		toggle.click()
		await find(mounted.root, "aside")
		await settle()
		await until(() => visibleRows(mounted.root) > 5, "rows show after the grid moves")
		toggle.click()
		await until(() => mounted.root.querySelector("aside") === null, "the panel closes")
		await settle()
		await until(() => visibleRows(mounted.root) > 5, "rows show after the grid moves back")
	})

	it("keeps its rows and place when its own element moves to a new parent", async () => {
		const mounted = mount(Host, {}, { width: 1000, height: 600 })
		dispose = mounted.dispose
		await find(mounted.root, 'table[role="grid"]')
		await until(() => rows(mounted.root) > 5, "rows render")
		const viewport = mounted.root.querySelector('table[role="grid"]')!.parentElement!
		viewport.scrollTop = 200 * 32
		await until(() => mounted.root.querySelector("tbody")?.textContent?.includes("Record 200") === true, "scrolled rows render")
		await settle()
		// a layout that docks a panel moves the grid's element, and the browser drops its scroll offset
		const grid = mounted.root.querySelector<HTMLElement>("[data-uicontext-collection]")!
		const frame = grid.parentElement!
		const dock = document.createElement("div")
		dock.setAttribute("style", "display: flex; flex-direction: column; height: 500px")
		frame.append(dock)
		dock.append(grid)
		await settle()
		await until(() => visibleRows(mounted.root) > 5, "rows show after the grid moves")
		expect(mounted.root.querySelector("tbody")?.textContent).toContain("Record 200")
		frame.append(grid)
		dock.remove()
		await settle()
		await until(() => visibleRows(mounted.root) > 5, "rows show after the grid moves back")
	})
})
