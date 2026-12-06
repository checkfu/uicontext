import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { afterEach, describe, expect, it } from "vitest"
import { userEvent } from "vitest/browser"
import { DataGrid } from "../../src/DataGrid.ts"
import { find, mount, until } from "./harness.ts"

const HostMessage = UiSchema.TaggedEnum({ Heard: { event: Schema.String } })
const Host = Html.component({
	name: "Host",
	props: Schema.Struct({ addColumn: Schema.optional(Schema.String), cellAction: Schema.optional(Schema.Boolean) }),
	model: Schema.Struct({ heard: Schema.Array(Schema.String) }),
	message: HostMessage,
}).make({
	init: () => ({ heard: [] }),
	update: { Heard: ($, { event }) => $.evolve({ heard: (heard) => [...heard, event] }) },
	view: (h, model) =>
		h.div.children(
			DataGrid(h, {
				props: {
					label: "Projects",
					title: { label: "Name", editable: true },
					records: [{
						id: "p1",
						title: "First project",
						values: { stage: "draft" },
						cells: h.props.cellAction ? { stage: { action: { id: "run", label: "Run again" } } } : undefined,
					}],
					fields: [{ key: "stage", label: "Stage", kind: "text" }],
					addColumn: h.props.addColumn,
					columnActions: [
						{ id: "edit", label: "Edit field" },
						{ id: "hide", label: "Hide field" },
					],
				},
				onEmit: {
					RequestedEdit: () => undefined,
					RequestedOpen: () => undefined,
					RequestedAction: () => undefined,
					RequestedCreate: () => undefined,
					RequestedView: () => HostMessage.Heard({ event: "sort" }),
					RequestedReorder: () => undefined,
					RequestedCellAction: ({ item, key, action }) => HostMessage.Heard({ event: `${item}:${key}:${action}` }),
					RequestedAddColumn: () => HostMessage.Heard({ event: "add-column" }),
					RequestedColumnAction: ({ key, action }) => HostMessage.Heard({ event: `${key}:${action}` }),
					Selected: () => undefined,
				},
			}),
			h.output.children(model.heard.join(" ")),
		),
})

let dispose = async () => {}
afterEach(() => dispose())

describe("K-TABLE in the browser", () => {
	it("keeps the frozen title beside the next column after a render", async () => {
		const mounted = mount(Host, {}, { width: 700 })
		dispose = mounted.dispose
		const grid = await find(mounted.root, 'table[role="grid"]')
		const lead = await find(grid, "thead th:nth-child(1)")
		const title = await find(grid, "thead th:nth-child(2)")
		const stage = await find(grid, "thead th:nth-child(3)")
		const expectAlignedColumns = () => {
			expect(lead.getBoundingClientRect().right).toBeCloseTo(title.getBoundingClientRect().left)
			expect(title.getBoundingClientRect().right).toBeCloseTo(stage.getBoundingClientRect().left)
		}
		expectAlignedColumns()
		stage.focus()
		await userEvent.keyboard("{Enter}")
		await until(() => mounted.root.querySelector("output")?.textContent === "sort", "sorting rerenders the table")
		expectAlignedColumns()
	})

	it("opens column actions from the header and returns focus after Escape or selection", async () => {
		const mounted = mount(Host, {})
		dispose = mounted.dispose
		await find(mounted.root, 'table[role="grid"]')
		const trigger = await find<HTMLButtonElement>(mounted.root, 'button[aria-label="Stage column menu"]')
		const header = trigger.closest("th")
		const menu = await find(mounted.root, '[role="dialog"][aria-label="Stage column"]')
		await userEvent.keyboard("{Tab}{ArrowUp}{ArrowRight}")
		await until(() => document.activeElement === header, "grid arrows reach the column header")
		expect(header?.getAttribute("aria-keyshortcuts")).toBe("Shift+F10")
		expect(getComputedStyle(trigger).opacity).toBe("1")

		await userEvent.keyboard("{Shift>}{F10}{/Shift}")
		await until(() => menu.matches(":popover-open"), "Shift+F10 opens column actions")
		await until(() => document.activeElement?.textContent === "Edit field", "the first action has focus")
		await userEvent.keyboard("{Escape}")
		await until(() => !menu.matches(":popover-open"), "Escape closes column actions")
		await until(() => document.activeElement === header, "Escape gives focus back to the header")

		await userEvent.keyboard("{ContextMenu}")
		await until(() => menu.matches(":popover-open"), "the Menu key opens column actions")
		await until(() => document.activeElement?.textContent === "Edit field", "the first action has focus again")
		await userEvent.keyboard("{Tab}")
		expect(document.activeElement?.textContent).toBe("Hide field")
		await userEvent.keyboard("{Enter}")
		await until(
			() => mounted.root.querySelector("output")?.textContent === "stage:hide",
			"only the action is requested",
		)
		await until(() => !menu.matches(":popover-open"), "choosing an action closes column actions")
		await until(() => document.activeElement === header, "choosing an action gives focus back to the header")
	})

	it("opens from the column's button without sorting and still allows sorting from the header", async () => {
		const mounted = mount(Host, {})
		dispose = mounted.dispose
		const trigger = await find<HTMLButtonElement>(mounted.root, 'button[aria-label="Stage column menu"]')
		const menu = await find(mounted.root, '[role="dialog"][aria-label="Stage column"]')
		await userEvent.click(trigger)
		await until(() => menu.matches(":popover-open"), "the menu button opens column actions")
		await until(() => document.activeElement?.textContent === "Edit field", "the first action has focus")
		expect(mounted.root.querySelector("output")?.textContent).toBe("")
		await userEvent.keyboard("{Escape}")
		await until(() => !menu.matches(":popover-open"), "Escape closes column actions")
		trigger.focus()
		await userEvent.keyboard("{Enter}")
		await until(() => menu.matches(":popover-open"), "Enter on the menu button reopens column actions")
		expect(mounted.root.querySelector("output")?.textContent).toBe("")
		await userEvent.keyboard("{Escape}")
		const header = trigger.closest("th")!
		header.focus()
		await userEvent.keyboard("{Enter}")
		await until(() => mounted.root.querySelector("output")?.textContent === "sort", "Enter on the header still sorts")
	})

	it.each([
		{ name: "Enter", key: "{Enter}" },
		{ name: "Space", key: " " },
	])("adds a column once with $name without editing the grid cell", async ({ key }) => {
		const mounted = mount(Host, { addColumn: "Add a property" })
		dispose = mounted.dispose
		const grid = await find(mounted.root, 'table[role="grid"]')
		const add = await find<HTMLButtonElement>(grid, 'button[aria-label="Add a property"]')
		const output = await find(mounted.root, "output")
		const nameEditor = 'input[aria-label="Name"]'
		add.focus()
		await userEvent.keyboard(key)
		await expect
			.poll(() => ({ events: output.textContent, editing: grid.querySelector(nameEditor) !== null }), { timeout: 3000 })
			.toEqual({ events: "add-column", editing: false })

		const nameCell = await find(grid, 'tbody td[role="rowheader"]')
		nameCell.focus()
		await userEvent.keyboard("{Enter}")
		const editor = await find<HTMLInputElement>(grid, nameEditor)
		expect(editor.value).toBe("First project")
		expect(output.textContent).toBe("add-column")
	})

	it.each([
		{ name: "Enter", key: "{Enter}" },
		{ name: "Space", key: " " },
	])("activates the focused cell button once with $name", async ({ key }) => {
		const mounted = mount(Host, { cellAction: true })
		dispose = mounted.dispose
		const grid = await find(mounted.root, 'table[role="grid"]')
		const button = await find<HTMLButtonElement>(grid, 'td[aria-colindex="3"] button[tabindex="-1"]')
		const cell = button.closest("td")!
		const output = await find(mounted.root, "output")
		const editor = 'input[aria-label="Stage"]'
		expect(button.textContent).toBe("Run again")

		button.focus()
		await userEvent.keyboard(key)
		await expect
			.poll(() => ({ events: output.textContent, editing: grid.querySelector(editor) !== null }), { timeout: 3000 })
			.toEqual({ events: "p1:stage:run", editing: false })
		expect(document.activeElement).toBe(button)

		cell.focus()
		await userEvent.keyboard("{Control>}{Enter}{/Control}")
		await until(() => output.textContent === "p1:stage:run p1:stage:run", "the cell shortcut still requests the action")
		await userEvent.keyboard("{Enter}")
		expect((await find<HTMLInputElement>(grid, editor)).value).toBe("draft")
		expect(output.textContent).toBe("p1:stage:run p1:stage:run")
	})

	it("fades its end while columns lie past it, and not once scrolled there", async () => {
		const mounted = mount(DataGrid, {
			label: "Deals",
			title: { label: "Deal" },
			records: [{ id: "d1", title: "Northwind Freight", values: { a: "1", b: "2", c: "3", d: "4" } }],
			fields: ["a", "b", "c", "d"].map((key) => ({ key, label: key.toUpperCase(), kind: "text" as const })),
		}, { width: 320 })
		dispose = mounted.dispose
		const grid = await find<HTMLElement>(mounted.root, "[role=grid]")
		const viewport = [...mounted.root.querySelectorAll<HTMLElement>("div")].find((d) => d.contains(grid) && getComputedStyle(d).overflowX === "auto")!
		await until(() => viewport.scrollWidth > viewport.clientWidth, "the columns run past the frame")
		await until(() => getComputedStyle(viewport).maskPosition.startsWith("-32px"), "the end fades")
		viewport.scrollLeft = viewport.scrollWidth
		await until(() => getComputedStyle(viewport).maskPosition.startsWith("0px"), "scrolled to the end, nothing fades")
	})

	it("choosing a row shows its actions without moving the rows", async () => {
		const mounted = mount(DataGrid, {
			label: "Deals",
			title: { label: "Deal" },
			records: [
				{ id: "d1", title: "Northwind Freight", values: {} },
				{ id: "d2", title: "Halcyon Health", values: {} },
			],
			fields: [],
		}, { width: 600 })
		dispose = mounted.dispose
		const second = await find<HTMLInputElement>(mounted.root, "input[aria-label='Select Halcyon Health']")
		const before = second.getBoundingClientRect().top
		second.click()
		await until(() => mounted.root.querySelector("[role=toolbar]") !== null, "the selection's actions show")
		expect(second.getBoundingClientRect().top).toBe(before)
	})

	it("in a narrow frame the footer's notes wrap whole, never a word per line", async () => {
		const mounted = mount(DataGrid, {
			label: "Deals",
			title: { label: "Deal" },
			records: [{ id: "d1", title: "Northwind Freight", values: {} }],
			fields: [],
			readOnly: "This example only filters and sorts.",
		}, { width: 300 })
		dispose = mounted.dispose
		await until(() => [...mounted.root.querySelectorAll("span")].some((s) => s.textContent?.includes("only filters")), "the footer shows")
		const span = [...mounted.root.querySelectorAll<HTMLElement>("span")].find((s) => s.textContent?.includes("only filters"))!
		// one line tall: the note keeps its words together
		expect(span.getBoundingClientRect().height).toBeLessThan(24)
	})

	it("puts focus on a just-added record's first cell", async () => {
		const AddMessage = UiSchema.TaggedEnum({ Added: {} })
		const Adder = Html.component({
			name: "TableAdder",
			model: Schema.Struct({ count: Schema.Number }),
			message: AddMessage,
		}).make({
			init: () => ({ count: 1 }),
			update: { Added: ($) => $.evolve({ count: (n) => n + 1 }) },
			view: (h, model) =>
				h.div.children(
					h.button.attrs({ type: "button", id: "add" }).on("click", AddMessage.Added()).children("Add"),
					DataGrid(h, {
						props: {
							label: "Candidates",
							title: { label: "Candidate", editable: true },
							records: Array.from({ length: model.count }, (_, i) => ({ id: `c${i + 1}`, title: `Candidate ${i + 1}`, values: {} })),
							fields: [],
							focusRecord: `c${model.count}`,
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
		const mounted = mount(Adder, {}, { width: 600 })
		dispose = mounted.dispose
		const add = await find<HTMLButtonElement>(mounted.root, "#add")
		await userEvent.click(add)
		await until(() => document.activeElement?.textContent?.includes("Candidate 2") === true, "the new row's first cell has focus")
	})
})
