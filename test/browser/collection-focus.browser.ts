import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { expect, it } from "vitest"
import { userEvent } from "vitest/browser"
import { RecordList } from "../../src/RecordList.ts"
import type { Item, Property } from "../../src/Property.ts"
import { DataGrid } from "../../src/DataGrid.ts"
import { find, mount, until } from "./harness.ts"

const items: ReadonlyArray<Item> = [
	{ id: "first", title: "First project", values: { stage: "draft", owner: "Kim" } },
	{ id: "second", title: "Second project", values: { stage: "draft", owner: "Lee" } },
	{ id: "third", title: "Third project", values: { stage: "done", owner: "Sam" } },
]
const properties: ReadonlyArray<Property> = [
	{
		key: "stage",
		label: "Stage",
		kind: "select",
		options: [
			{ value: "draft", label: "Draft" },
			{ value: "done", label: "Done" },
		],
	},
	{ key: "owner", label: "Owner", kind: "text" },
]
const manyItems: ReadonlyArray<Item> = Array.from({ length: 120 }, (_, index) => ({
	id: String(index),
	title: `Project ${index + 1}`,
	values: {},
}))
const ignore = () => undefined
const Message = UiSchema.TaggedEnum({ HideStage: {}, Ungroup: {}, Clear: {}, Reverse: {} })

const Host = Html.component({
	name: "CollectionFocus",
	props: Schema.Struct({
		kind: Schema.Literals(["table", "list"]),
		many: Schema.optional(Schema.Boolean),
	}),
	model: Schema.Struct({
		stage: Schema.Boolean,
		grouped: Schema.Boolean,
		empty: Schema.Boolean,
		reverse: Schema.Boolean,
	}),
	message: Message,
}).make({
	init: () => ({ stage: true, grouped: true, empty: false, reverse: false }),
	update: {
		HideStage: ($) => $.evolve({ stage: false }),
		Ungroup: ($) => $.evolve({ grouped: false }),
		Clear: ($) => $.evolve({ empty: true }),
		Reverse: ($) => $.evolve({ reverse: true }),
	},
	view: (h, model) => {
		const props = {
			label: "Projects",
			items: model.empty ? [] : h.props.many === true ? manyItems : model.reverse ? items.toReversed() : items,
			properties,
			columns: model.stage ? [{ key: "stage" }, { key: "owner" }] : [{ key: "owner" }],
			selectable: false,
		}
		return h.div.children(
			h.button.attrs({ id: "hide-stage", type: "button" }).on("click", Message.HideStage()).children("Hide stage"),
			h.button.attrs({ id: "ungroup", type: "button" }).on("click", Message.Ungroup()).children("Ungroup"),
			h.button.attrs({ id: "reverse", type: "button" }).on("click", Message.Reverse()).children("Reverse"),
			h.button.attrs({ id: "clear", type: "button" }).on("click", Message.Clear()).children("Clear projects"),
			h.props.kind === "table"
				? DataGrid(h, {
						props: {
							label: props.label,
							records: props.items,
							fields: props.properties,
							view: { hidden: model.stage ? [] : ["stage"] },
							selectable: props.selectable,
						},
						onEmit: {
							RequestedEdit: ignore,
							RequestedOpen: ignore,
							RequestedAction: ignore,
							RequestedCreate: ignore,
							RequestedView: ignore,
							RequestedReorder: ignore,
							RequestedCellAction: ignore,
							RequestedAddColumn: ignore,
							RequestedColumnAction: ignore,
							Selected: ignore,
						},
					})
				: RecordList(h, {
						props: {
							label: props.label,
							records: props.items,
							fields: props.properties,
							columns: props.columns,
							selectable: props.selectable,
							view: { groupBy: model.grouped ? "stage" : null },
						},
						onEmit: {
							RequestedNewChoice: () => undefined, RequestedMore: () => undefined,
							RequestedEdit: ignore,
							RequestedOpen: ignore,
							RequestedAction: ignore,
							RequestedReorder: ignore,
							RequestedCreate: ignore,
							RequestedView: ignore,
							Selected: ignore,
						},
					}),
		)
	},
})

const tabStops = (grid: HTMLElement) => Array.from(grid.querySelectorAll('[tabindex="0"]'))
const press = async (root: HTMLElement, selector: string) => {
	const button = await find<HTMLButtonElement>(root, selector)
	button.click()
}
const focus = async (cell: HTMLElement) => {
	cell.focus()
	await until(() => document.activeElement === cell && cell.tabIndex === 0, "the current cell holds focus")
}

it.each(["header", "row"] as const)("Table repairs focus when the focused %s column disappears", async (part) => {
	const { root, dispose } = mount(Host, { kind: "table" })
	try {
		const grid = await find(root, '[role="grid"]')
		const row = await find(grid, part === "header" ? "thead tr" : "tbody tr:nth-child(2)")
		const cells = Array.from(row.querySelectorAll<HTMLElement>("th[role], td[role]"))
		const [title, stage, owner] = cells.slice(-3)
		expect(title).toBeDefined()
		expect(stage?.textContent).toContain(part === "header" ? "Stage" : "Draft")
		await focus(stage!)
		await press(root, "#hide-stage")
		await until(() => !stage!.isConnected, "the focused Stage cell is removed")
		await expect.poll(() => tabStops(grid)).toEqual([title])
		await expect.poll(() => document.activeElement).toBe(title)
		await userEvent.keyboard("{ArrowRight}")
		await expect.poll(() => document.activeElement).toBe(owner)
		expect(tabStops(grid)).toEqual([owner])
	} finally {
		await dispose()
	}
})

it("Table keeps the same focused row on reorder and lets an outside button keep focus when rows clear", async () => {
	const { root, dispose } = mount(Host, { kind: "table" })
	try {
		const grid = await find(root, '[role="grid"]')
		const title = await find(grid, 'tbody tr:first-child [role="rowheader"]')
		await focus(title)
		await press(root, "#reverse")
		await until(() => grid.querySelector('tbody tr:first-child [role="rowheader"]')?.textContent?.includes("Third") === true, "rows reorder")
		expect(document.activeElement).toBe(title)
		expect(tabStops(grid)).toEqual([title])

		const clear = await find<HTMLButtonElement>(root, "#clear")
		clear.focus()
		await userEvent.keyboard("{Enter}")
		await until(() => !title.isConnected, "all body rows are removed")
		expect(document.activeElement).toBe(clear)
		const header = await find(grid, "thead th[role=columnheader][tabindex='0']")
		expect(tabStops(grid)).toEqual([header])
		await userEvent.keyboard("{Tab}")
		expect(document.activeElement).toBe(header)
	} finally {
		await dispose()
	}
})

it("List repairs focus when a column disappears from a visible row", async () => {
	const { root, dispose } = mount(Host, { kind: "list" })
	try {
		const grid = await find(root, '[role="treegrid"]')
		const row = await find(grid, '[aria-level="2"]:nth-child(3)')
		const [title, stage, owner] = row.querySelectorAll<HTMLElement>('[role="gridcell"]')
		expect(title?.textContent).toContain("Second")
		expect(stage?.textContent).toContain("Draft")
		await focus(stage!)
		await press(root, "#hide-stage")
		await until(() => !stage!.isConnected, "the focused Stage cell is removed")
		await expect.poll(() => tabStops(grid)).toEqual([title])
		await expect.poll(() => document.activeElement).toBe(title)
		await userEvent.keyboard("{ArrowRight}")
		await expect.poll(() => document.activeElement).toBe(owner)
	} finally {
		await dispose()
	}
})

it.each(["collapse", "ungroup"] as const)("List keeps a tab stop after a %s while focus is outside", async (change) => {
	const { root, dispose } = mount(Host, { kind: "list" })
	try {
		const grid = await find(root, '[role="treegrid"]')
		const group = await find(grid, '[aria-expanded="true"] [role="gridcell"]')
		const second = await find(grid, '[aria-level="2"]:nth-child(3) [role="gridcell"]')
		const outside = await find(root, "#clear")
		await focus(change === "collapse" ? second : group)
		outside.focus()
		if (change === "collapse") group.click()
		else await press(root, "#ungroup")
		await until(() => !(change === "collapse" ? second : group).isConnected, "the previous target is removed")
		const first = await find(grid, '[role="row"]:first-child [role="gridcell"]')
		expect(first.textContent).toContain(change === "collapse" ? "Draft" : "First")
		await expect.poll(() => tabStops(grid)).toEqual([first])
		expect(document.activeElement).toBe(outside)
		await userEvent.keyboard("{Tab}")
		await expect.poll(() => document.activeElement).toBe(first)
		await userEvent.keyboard("{ArrowDown}")
		await expect.poll(() => document.activeElement?.textContent).toContain(change === "collapse" ? "Done" : "Second")
	} finally {
		await dispose()
	}
})

it("Table moves to offscreen rows and back with the native grid keys", async () => {
	const { root, dispose } = mount(Host, { kind: "table", many: true }, { height: 300 })
	try {
		const grid = await find(root, '[role="grid"]')
		const first = await find(grid, 'tbody tr:first-child [role="rowheader"]')
		await focus(first)
		expect(grid.textContent).not.toContain("Project 120")
		await userEvent.keyboard("{Control>}{End}{/Control}")
		await expect.poll(() => document.activeElement?.closest("tr")?.textContent).toContain("Project 120")
		expect(document.activeElement?.getAttribute("aria-colindex")).toBe("4")
		expect(tabStops(grid)).toEqual([document.activeElement])
		await userEvent.keyboard("{Control>}{Home}{/Control}")
		// the cell's own text, without the lock reason it carries for screen readers' descriptions
		const ownText = (cell: Element | null) => {
			const copy = cell?.cloneNode(true) as Element | undefined
			copy?.querySelectorAll('[aria-hidden="true"]').forEach((hidden) => hidden.remove())
			return copy?.textContent?.trim()
		}
		await expect.poll(() => ownText(document.activeElement)).toBe("Project 1")
		expect(tabStops(grid)).toEqual([document.activeElement])
	} finally {
		await dispose()
	}
})
