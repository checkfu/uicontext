import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { afterEach, describe, expect, it } from "vitest"
import { DataGrid } from "../../src/DataGrid.ts"
import type { Item, Property } from "../../src/domain/Record.ts"
import { only } from "../../src/Emit.ts"
import { PageTree } from "../../src/PageTree.ts"
import { RecordList } from "../../src/RecordList.ts"
import { Timeline } from "../../src/Timeline.ts"
import { TreeTable } from "../../src/TreeTable.ts"
import { frames, mount, until } from "./harness.ts"

// A long list draws only the rows near the view, and one of its rows is the Tab stop. Scrolled away
// with a wheel before anything in it has focus, it still has one: Tab comes in at a row.

let dispose = async () => {}
afterEach(() => dispose())

const fields: ReadonlyArray<Property> = [
	{ key: "size", label: "Size", kind: "number" },
	{ key: "start", label: "Start", kind: "date" },
	{ key: "end", label: "End", kind: "date" },
]
const records: ReadonlyArray<Item> = Array.from({ length: 400 }, (_, i) => ({ id: `r${i}`, title: `Row ${i}`, values: { size: i, start: "2026-12-07", end: "2026-12-18" } }))
const size = { width: 900, height: 400 }

// a tree table has a slot, which only a parent can fill
const Tree = Html.component({ name: "TreeHost", model: Schema.Struct({}), message: Schema.Never }).make({
	init: () => ({}),
	update: ($) => $.model,
	view: (h) =>
		h.div.attrs({ style: "height:100%;display:flex;flex-direction:column" }).children(
			TreeTable(h, { props: { label: "Rows", expanded: [], columns: [{ key: "name", label: "Name" }], rows: records.map(({ id, title }) => ({ id, parent: null, cells: { name: title } })) }, onEmit: only({}) }),
		),
})

const lists = {
	RecordList: () => mount(RecordList, { label: "Rows", records, fields }, size),
	DataGrid: () => mount(DataGrid, { label: "Rows", records, fields }, size),
	TreeTable: () => mount(Tree, {}, size),
	Timeline: () => mount(Timeline, { label: "Rows", records, fields, view: { start: "start", end: "end" }, from: "2026-11-30", to: "2027-01-31" }, size),
	PageTree: () => mount(PageTree, { label: "Rows", pages: records.map(({ id, title }) => ({ id, title, section: "workspace" as const })), expanded: [] }, size),
}

/** The list's own scroller, or the page's around one that has none. */
const scrollerOf = (root: HTMLElement) => {
	const own = [...root.querySelectorAll<HTMLElement>("*")].find((el) => el.scrollHeight > el.clientHeight + 1000 && /auto|scroll/u.test(getComputedStyle(el).overflowY))
	if (own === undefined) root.style.overflowY = "auto"
	return own ?? root
}
const ROWS = "tr,[role=row],[role=treeitem]"
const named = /Row (\d+)/u
const drawn = (root: HTMLElement) => [...root.querySelectorAll(ROWS)].flatMap((el) => named.exec(el.textContent ?? "")?.[1] ?? []).map(Number)
/** The rows, by number, that Tab would stop at. */
const stops = (root: HTMLElement) =>
	[...root.querySelectorAll<HTMLElement>("[tabindex='0']")].flatMap((el) => {
		const row = named.exec((el.closest(ROWS) ?? el).textContent ?? "")
		return row === null || el.querySelector(ROWS) !== null ? [] : [Number(row[1])]
	})

describe("a long list scrolled before it has focus", () => {
	it.each(Object.entries(lists))("%s keeps one row to Tab to", async (_, open) => {
		const mounted = open()
		dispose = mounted.dispose
		await until(() => drawn(mounted.root).includes(0), "the rows")
		await frames(4)
		expect(stops(mounted.root)).toEqual([0])
		scrollerOf(mounted.root).scrollTop = 6000
		await until(() => Math.min(...drawn(mounted.root)) > 60, "rows further down")
		await frames(4)
		const [stop, ...others] = stops(mounted.root)
		expect(others).toEqual([])
		expect(stop).toBeGreaterThan(60)
	})
})
