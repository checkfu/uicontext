import type { DataGridModel, DataGridProps } from "../DataGrid.ts"
import type { Item, Property, View } from "../domain/Record.ts"
import { viewOf, visibleFields } from "../domain/Record.ts"
import { nestRecords } from "../domain/RecordTree.ts"
import { TITLE, type Group, groupItems, kindWidth, sortItems } from "../Property.ts"
import { filterItems } from "../Filter.ts"
import { tableLead } from "../collection.stylex.ts"

// What the Data Grid shows and where: its columns (the title first), the rows in body order with
// their groups and nesting, and each one's place, for DataGrid.ts's update and view. It asks for a
// layout with `layoutOf(props, collapsed)`, which is kept per `records` until the view changes.

/** the header row's id, for focus */
export const HEADER = ":header"
/** the lead column's width: wider on a touch screen, where its checkbox and tools are finger-sized */
export const leadOf = (props: { readonly openable?: boolean | undefined }) => (props.openable === true ? tableLead.openable : tableLead.width)

export interface Column {
	readonly key: string
	readonly property: Property
	readonly width: number
	/** where a frozen column sticks, as a CSS length; undefined when it scrolls */
	readonly left: string | undefined
}

export type Entry =
	| { readonly _tag: "Group"; readonly group: Group; readonly collapsed: boolean }
	| { readonly _tag: "Row"; readonly item: Item }

/** With the view's `subItems`: a row's depth, how many rows sit right under it, and whether they're folded. */
export interface Nesting {
	readonly depth: number
	readonly children: number
	readonly folded: boolean
}

export interface Layout {
	readonly view: View
	/** what the body shows, in order: group headers and the rows of open groups */
	readonly entries: ReadonlyArray<Entry>
	/** an entry's index, by row id or group key */
	readonly at: ReadonlyMap<string, number>
	/** the rows the body shows, in order, for paste */
	readonly visible: ReadonlyArray<Item>
	readonly grouped: Property | undefined
	/** every row the view shows, in display order, folded ones included */
	readonly order: ReadonlyArray<Item>
	/** a row's number, counted within its group */
	readonly numbers: ReadonlyMap<string, number>
	readonly keys: ReadonlyArray<string>
	/** every record by id, the ones the filter leaves out included */
	readonly byId: ReadonlyMap<string, Item>
	readonly index: ReadonlyMap<string, number>
	/** the title first, then the columns */
	readonly columns: ReadonlyArray<Column>
	readonly cells: ReadonlyArray<string>
	/** a body row's index among `visible`, for cell ranges */
	readonly row: ReadonlyMap<string, number>
	/** the frozen fields after the title */
	readonly frozen: number
	/** how far the frozen columns reach, as a CSS length: what a focused cell must clear */
	readonly frozenEdge: string
	/** each shown row's place among sub-items, when the view nests them */
	readonly nested: ReadonlyMap<string, Nesting> | undefined
}

/** The title column's width: its own on a wide grid; on a phone, where it doesn't stay put, most of the grid. */
export const titleWidth = (width: number) => `min(${width}px, max(45cqi, min(60cqi, 560px - 40cqi)))`

export const rowKey = (id: string) => `r:${id}`
export const groupKey = (value: string) => `g:${value}`
export const isGroupKey = (key: string) => key.startsWith("g:")

const layouts = new WeakMap<
	ReadonlyArray<Item>,
	{ readonly key: string; readonly fields: ReadonlyArray<Property>; readonly layout: Layout }
>()

export const titlePropertyOf = (props: DataGridProps): Property => ({
	key: TITLE,
	label: props.title?.label ?? "Name",
	kind: "text",
	empty: "Untitled",
})

export const layoutOf = (props: DataGridProps, collapsed: ReadonlyArray<string>): Layout => {
	const view = viewOf(props.view, "table")
	const cacheKey = JSON.stringify([view, props.title, props.locale, props.fields.length, collapsed])
	const cached = layouts.get(props.records)
	if (cached !== undefined && cached.key === cacheKey && cached.fields === props.fields) return cached.layout
	const widths = view.widths ?? {}
	const title: Column = {
		key: TITLE,
		property: titlePropertyOf(props),
		width: widths[TITLE] ?? props.title?.width ?? 280,
		left: leadOf(props),
	}
	const shown = visibleFields(props.fields, view)
	const frozen = Math.max(0, Math.min(shown.length, Math.floor(view.frozen ?? 0)))
	let edge = 0
	const columns = [
		title,
		...shown.map((property, n) => {
			const width = widths[property.key] ?? kindWidth[property.kind]
			const left = n < frozen ? `calc(${leadOf(props)} + ${edge}px + ${titleWidth(title.width)})` : undefined
			if (n < frozen) edge += width
			return { key: property.key, property, width, left }
		}),
	]
	const sorted = sortItems(filterItems(props.records, view.filter, props.fields), props.fields, view.sort, props.locale)
	const grouped = view.groupBy === null ? undefined : props.fields.find((p) => p.key === view.groupBy)
	const entries: Array<Entry> = []
	const order: Array<Item> = []
	const numbers = new Map<string, number>()
	// with sub-items, rows sit under their parent; a folded parent's rows are left out
	const parent = view.subItems === undefined ? undefined : props.fields.find((p) => p.key === view.subItems)
	const folded = collapsed.flatMap((key) => (key.startsWith("r:") ? [key.slice(2)] : []))
	const nested = parent === undefined ? undefined : new Map<string, Nesting>()
	const rowsOf = (items: ReadonlyArray<Item>, closed: boolean) => {
		const open = parent === undefined ? undefined : new Set(nestRecords(items, parent.key, folded).map((row) => row.item.id))
		const rows = parent === undefined ? items.map((item) => ({ item, depth: 0, children: 0, folded: false })) : nestRecords(items, parent.key)
		rows.forEach((row, n) => {
			order.push(row.item)
			numbers.set(row.item.id, n + 1)
			nested?.set(row.item.id, { depth: row.depth, children: row.children, folded: folded.includes(row.item.id) })
			if (!closed && (open === undefined || open.has(row.item.id))) entries.push({ _tag: "Row", item: row.item })
		})
	}
	if (grouped === undefined) rowsOf(sorted, false)
	else {
		for (const group of groupItems(sorted, grouped, { locale: props.locale })) {
			const closed = collapsed.includes(group.value)
			entries.push({ _tag: "Group", group, collapsed: closed })
			rowsOf(group.items, closed)
		}
	}
	const layout: Layout = {
		view,
		entries,
		at: new Map(entries.map((e, n) => [e._tag === "Group" ? groupKey(e.group.value) : e.item.id, n])),
		visible: entries.flatMap((e) => (e._tag === "Row" ? [e.item] : [])),
		grouped,
		order,
		numbers,
		keys: entries.map((e) => (e._tag === "Group" ? groupKey(e.group.value) : rowKey(e.item.id))),
		byId: new Map(props.records.map((i) => [i.id, i])),
		index: new Map(order.map((i, n) => [i.id, n])),
		columns,
		cells: columns.map((c) => c.key),
		row: new Map(entries.flatMap((e) => (e._tag === "Row" ? [e.item.id] : [])).map((id, n) => [id, n])),
		frozen,
		frozenEdge: `calc(${leadOf(props)} + ${edge}px + ${titleWidth(title.width)})`,
		nested,
	}
	layouts.set(props.records, { key: cacheKey, fields: props.fields, layout })
	return layout
}

/** What focus calls an entry: a group by its key, a row by its record; with none, focus is on the header. */
export const idOf = (entry: Entry | undefined) => (entry === undefined ? HEADER : entry._tag === "Group" ? groupKey(entry.group.value) : entry.item.id)

export const effectiveFocus = (layout: Layout, focus: DataGridModel["focus"]): NonNullable<DataGridModel["focus"]> => {
	if (focus !== null && (focus.item === HEADER || layout.at.has(focus.item))) {
		return layout.cells.includes(focus.key) ? focus : { item: focus.item, key: TITLE }
	}
	return { item: idOf(layout.entries[0]), key: TITLE }
}

/** A cell range: its rows in body order and its columns, or null when focus isn't on a body cell. */
export interface Range {
	readonly rows: ReadonlyArray<Item>
	readonly keys: ReadonlyArray<string>
	/** one cell: no range to speak of */
	readonly single: boolean
}

export const rangeOf = (model: DataGridModel, layout: Layout): Range | null => {
	const focus = model.focus
	if (focus === null) return null
	const at = layout.row.get(focus.item)
	const col = layout.cells.indexOf(focus.key)
	if (at === undefined || col < 0) return null
	const anchor = model.range
	const from = anchor === null ? undefined : layout.row.get(anchor.item)
	const fromCol = anchor === null ? -1 : layout.cells.indexOf(anchor.key)
	if (from === undefined || fromCol < 0) return { rows: [layout.visible[at]!], keys: [focus.key], single: true }
	const rows = layout.visible.slice(Math.min(at, from), Math.max(at, from) + 1)
	const keys = layout.cells.slice(Math.min(col, fromCol), Math.max(col, fromCol) + 1)
	return { rows, keys, single: rows.length === 1 && keys.length === 1 }
}
