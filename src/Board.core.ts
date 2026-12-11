import { UiSchema } from "effect/ui"
import { Schema } from "effect"
import { formatNumber } from "./domain/Format.ts"
import { Outcome } from "./domain/Outcome.ts"
import { RecordMenu } from "./RecordMenu.core.ts"
import { Completion, completedByRecency, withinCompleted } from "./domain/Completion.ts"
import type { MenuEntry, MenuEvents } from "./Menu.core.ts"
import { FieldShortcut, Item, NewChoice, Property, RecordViewEvents, type Value, type View, ViewInput, viewOf } from "./domain/Record.ts"
import {
	type Edit,
	filterItems,
	formatValue,
	type Group,
	groupItems,
	groupValue,
	isEmptyFilter,
	ItemAction,
	readValue,
	recordName,
	sameValue,
	shownEdit,
	sortedDropValues,
	sortItems,
	valueKind,
} from "./domain/RecordQuery.ts"

// The board's shared rules, with no host: its props and events, the columns as the person sees them,
// and what moving a card asks for. The browser's Board (./Board.ts) drags with the pointer and the
// keyboard; a phone's (./native/Board.ts) drags with a pan. Both plan a move here, so a card lands in
// the same column and place, and the same request goes to the app.

/** A field shown on each card: after the title, or in the card's top corner (an avatar). */
export const BoardCardProperty = /* @__PURE__ */ Schema.Struct({
	/** the field to show */
	key: Schema.String,
	/** in the card's corner or its footer; the footer by default */
	at: Schema.optional(Schema.Literals(["corner", "footer"])),
	/** only the value's glyph */
	iconOnly: Schema.optional(Schema.Boolean),
})
export type BoardCardProperty = typeof BoardCardProperty.Type

export const BoardProps = /* @__PURE__ */ Schema.Struct({
	/** the board's accessible name: "Issues" */
	label: Schema.String,
	/** this board's id for agents, unique on the page; `board:<label>` by default */
	agentId: Schema.optional(Schema.String),
	/** the records to show, in the order the app gives them */
	records: Schema.Array(Item),
	/** the fields the records share: their kinds, choices and formats */
	fields: Schema.Array(Property),
	/**
	 * how the records show: `groupBy` is the field whose choices are the columns (the first select
	 * field by default), `sort` the order within a column, `filter` which cards show, `hidden` the
	 * fields kept off the cards
	 */
	view: Schema.optional(ViewInput),
	/** what each card shows besides its title; the view's other visible fields, in the footer, by default */
	card: Schema.optional(Schema.Array(BoardCardProperty)),
	/** cards can be put in order within a column (Alt+Arrow, or a drop between cards) */
	reorderable: Schema.optional(Schema.Boolean),
	/**
	 * a number field summed on each column's header, in short form ("$1.2M"): a pipeline's amount per
	 * stage. The sum follows a moved card at once, before the app answers
	 */
	total: Schema.optional(Schema.String),
	/** show the column for records with no value ("No assignee") even when it has none; by default, when the field names its empty value */
	showEmptyGroup: Schema.optional(Schema.Boolean),
	/**
	 * columns to leave out, by value: "canceled". Given (even empty), each column's menu offers Hide
	 * and the hidden ones wait in a rail after the last column, with their counts, to be shown again:
	 * both ask with `RequestedColumnVisibility`
	 */
	hiddenColumns: Schema.optional(Schema.Array(Schema.String)),
	/** a "+" on each column header, emitting `RequestedCreate` with the column's value */
	create: Schema.optional(Schema.String),
	/** what the cards are, for counts: { one: "issue", other: "issues" }; cards by default */
	noun: Schema.optional(Schema.Struct({ one: Schema.String, other: Schema.String })),
	/** what makes a record finished, so the view's `completed` window and `completedByRecency` apply */
	completion: Schema.optional(Completion),
	/** today in the reader's time zone, an ISO day, for the finished window; the device's by default */
	today: Schema.optional(Schema.String),
	/**
	 * the "+" opens a title field at the top of the column instead: Enter asks for a record with that
	 * title (`RequestedCreate` with `group` and `title`) and leaves the field open for the next one
	 */
	quickAdd: Schema.optional(Schema.Boolean),
	/** how many cards a column should hold, by its value: `{ doing: 3 }`. A column over its limit says so */
	limits: Schema.optional(Schema.Record(Schema.String, Schema.Number)),
	/** show a checkbox on each record, and report the selection */
	selectable: Schema.optional(Schema.Boolean),
	/** actions offered on each record, such as archive or delete */
	actions: Schema.optional(Schema.Array(ItemAction)),
	/** single keys that open a field's picker on the focused card: `{ key: "s", field: "status" }` */
	shortcuts: Schema.optional(Schema.Array(FieldShortcut)),
	/**
	 * what a right click (a long press by touch) on a record opens: its fields' choices, then the app's
	 * entries. It applies to the selection when the record is in it. Without it, the browser's own menu
	 */
	menu: Schema.optional(RecordMenu),
	/**
	 * How Space shows a record: a card over the view's top end that follows focus and the pointer
	 * while it's open ("card", the default), or a side sheet that takes focus ("sheet").
	 */
	peek: Schema.optional(Schema.Literals(["card", "sheet"])),
	/** why cards can't be moved here: "You can view this board, not edit it" */
	readOnly: Schema.optional(Schema.String),
	/** show placeholder rows while the records load */
	loading: Schema.optional(Schema.Boolean),
	/** how each requested change settled: pending, accepted, or refused with a reason */
	outcomes: Schema.optional(Schema.Array(Outcome)),
	/** a message about the whole view, such as a failed save */
	notice: Schema.optional(Schema.NullOr(Schema.String)),
	/** the locale numbers and dates are formatted in; the browser's by default */
	locale: Schema.optional(Schema.String),
	/** how wide columns are: `regular` (300px, the default) or `narrow` (240px), for a board inside a page */
	columnWidth: Schema.optional(Schema.Literals(["regular", "narrow"])),
	/** how tightly cards sit: `comfortable` (the default) or `compact`, with less padding and smaller gaps */
	density: Schema.optional(Schema.Literals(["comfortable", "compact"])),
})
export type BoardProps = typeof BoardProps.Type

/** The record-view events: a board never asks for a new view, so it never emits `RequestedView`. */
export const BoardEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	...RecordViewEvents,
	/** a choice named in a field's picker that the field doesn't have yet (its `create`) */
	RequestedNewChoice: NewChoice,
	/** a column's menu asked to hide it, or the hidden-columns rail to show it: update `hiddenColumns` */
	RequestedColumnVisibility: { group: Schema.String, hidden: Schema.Boolean },
})
export type BoardEvents = typeof BoardEvents.Type

/** What a board keeps that the rules here read: edits asked for and not settled, and cards placed by hand. */
export interface BoardState {
	readonly pending: ReadonlyArray<Edit>
	/** where cards moved here sit until the app's order shows them there */
	readonly placed: ReadonlyArray<{ readonly item: string; readonly before: string | null }>
}

export interface BoardColumn {
	readonly group: Group
	readonly items: ReadonlyArray<Item>
	/** while the filter hides some of the column's records: how many it has in all ("2 / 3") */
	readonly total?: number | undefined
}

export interface BoardLayout {
	readonly columns: ReadonlyArray<BoardColumn>
	readonly byId: ReadonlyMap<string, Item>
	/** item id to [column, row] */
	readonly at: ReadonlyMap<string, readonly [number, number]>
	/** every card, column by column: the order a peek steps through */
	readonly order: ReadonlyArray<string>
	readonly property: Property | undefined
	/** the field the columns come from */
	readonly groupBy: string
	/** how many records the view's filter hides: "8 hidden by filters" */
	readonly hidden: number
	/** the records the view's filter lets through */
	readonly count: number
}

/** The field the columns come from: the view's `groupBy`, or the first select field. */
export const boardGroupBy = (props: Pick<BoardProps, "view" | "fields">): string =>
	props.view?.groupBy ?? props.fields.find((f) => f.kind === "select")?.key ?? ""

/**
 * How a sorted board takes a card from another column: it lands where the sort puts it. `placeable`
 * when the person may choose its place instead (the browser: holding mod), which rewrites the sort
 * field to fit its new neighbours; only a choice a person sets (a priority) can be rewritten.
 * Undefined while the board keeps a manual order.
 */
export const sortedDrop = (props: Pick<BoardProps, "view" | "fields" | "reorderable">): { readonly field: Property; readonly placeable: boolean } | undefined => {
	const lead = viewOf(props.view, "board").sort[0]
	const field = lead === undefined ? undefined : props.fields.find((f) => f.key === lead.key)
	if (field === undefined || field.key === boardGroupBy(props)) return undefined
	return { field, placeable: props.reorderable === true && field.readOnly === undefined && valueKind(field) === "select" }
}

/** A card's value for `key`: the one asked for while its edit is pending, else the record's. */
export const shownValue = (state: BoardState, props: BoardProps, item: Item, key: string): Value => {
	const shown = shownEdit(state.pending, props.outcomes, item, key)
	return shown._tag === "Pending" ? shown.value : readValue(item, key)
}

// Record identity owns the cache. Fields and outcomes are immutable inputs; the key covers grouping, ordering and tentative placement.
const layouts = new WeakMap<
	ReadonlyArray<Item>,
	{
		readonly key: string
		readonly fields: BoardProps["fields"]
		readonly outcomes: BoardProps["outcomes"]
		readonly layout: BoardLayout
	}
>()

/** The columns and their cards as the person sees them: filtered, sorted, grouped, with moves applied. */
export const layoutOf = (model: BoardState, props: BoardProps): BoardLayout => {
	const view = viewOf(props.view, "board")
	const groupBy = boardGroupBy(props)
	const property = props.fields.find((p) => p.key === groupBy)
	// edits that move a card: its column, and the field its column is sorted by
	const live = model.pending.filter((e) => e.key === groupBy || view.sort.some((s) => s.key === e.key))
	const cacheKey = JSON.stringify([
		view.sort,
		view.filter,
		groupBy,
		props.hiddenColumns,
		props.showEmptyGroup,
		props.completion,
		props.today,
		view.completed,
		view.completedByRecency,
		view.emptyGroups,
		live,
		model.placed,
		props.locale,
	])
	const cached = layouts.get(props.records)
	if (cached !== undefined && cached.key === cacheKey && cached.fields === props.fields && cached.outcomes === props.outcomes) {
		return cached.layout
	}
	// finished records outside the view's window leave before the filter, so they never count as hidden by it
	const windowed = withinCompleted(props.records, view, props.completion, props.today)
	const records = filterItems(windowed, view.filter, props.fields)
	// a card asked to move sits in its new column until the app answers
	const shown =
		live.length === 0
			? records
			: records.map((item) => {
					const changed = Object.fromEntries(
						[...new Set(live.filter((e) => e.item === item.id).map((e) => e.key))].flatMap((key) => {
							const value = shownValue(model, props, item, key)
							return sameValue(value, item.values[key]) ? [] : [[key, value]]
						}),
					)
					return Object.keys(changed).length === 0 ? item : { ...item, values: { ...item.values, ...changed } }
				})
	const sorted = completedByRecency(sortItems(shown, props.fields, view.sort, props.locale), view, props.completion)
	const groups =
		property === undefined
			? []
			: groupItems(sorted, property, { all: true, locale: props.locale }).filter(
					(g) =>
						!(props.hiddenColumns ?? []).includes(g.value) &&
						(g.value !== "" || (props.showEmptyGroup ?? property.empty !== undefined) || g.items.length > 0),
				)
	// while the filter hides records, each column says how many it has in all
	const hidden = isEmptyFilter(view.filter) ? 0 : windowed.length - records.length
	const totals = new Map<string, number>()
	if (hidden > 0 && property !== undefined) {
		for (const item of windowed) {
			const value = groupValue(item.values[property.key])
			totals.set(value, (totals.get(value) ?? 0) + 1)
		}
	}
	const everyColumn = groups.map((group) => {
		let items = [...group.items]
		for (const { item, before } of model.placed) {
			const from = items.findIndex((i) => i.id === item)
			if (from < 0) continue
			const [card] = items.splice(from, 1)
			const to = before === null ? -1 : items.findIndex((i) => i.id === before)
			items = to < 0 ? [...items, card!] : [...items.slice(0, to), card!, ...items.slice(to)]
		}
		const total = totals.get(group.value)
		return total === undefined || total <= items.length ? { group, items } : { group, items, total }
	})
	// a view that hides empty columns keeps the ones with cards
	const columns = view.emptyGroups === false ? everyColumn.filter((column) => column.items.length > 0) : everyColumn
	const at = new Map<string, readonly [number, number]>()
	columns.forEach((c, ci) => c.items.forEach((item, ri) => at.set(item.id, [ci, ri])))
	const layout = {
		columns,
		byId: new Map(records.map((i) => [i.id, i])),
		at,
		order: columns.flatMap((c) => c.items.map((i) => i.id)),
		property,
		groupBy,
		count: records.length,
		hidden,
	}
	layouts.set(props.records, { key: cacheKey, fields: props.fields, outcomes: props.outcomes, layout })
	return layout
}

/** The view with its filter cleared, for "Clear filters" under a filtered board. */
export const unfilteredBoard = (props: Pick<BoardProps, "view">) => {
	const view = viewOf(props.view, "board")
	return { ...view, filter: { conditions: [], match: view.filter.match } }
}

/** Why a card's field can't change here, or undefined when it can. */
export const lockedReason = (props: BoardProps, item: Item, key: string): string | undefined => {
	if (props.readOnly !== undefined) return props.readOnly
	const property = props.fields.find((p) => p.key === key)
	if (property === undefined) return `There's no field ${key}.`
	return item.locked ?? property.readOnly ?? item.cells?.[key]?.locked
}

/** The sum of a number field over a column's cards; values that aren't numbers count as nothing. */
export const sumOf = (items: ReadonlyArray<Item>, key: string) =>
	items.reduce((sum, item) => sum + (typeof item.values[key] === "number" ? (item.values[key] as number) : 0), 0)

/** A column's total in short form, "$1.2M" or "48K", so it fits beside the column's name. */
export const shortTotal = (field: Property, value: number, locale: string | undefined) => {
	const currency = field.format?.style === "currency" ? field.format.currency ?? "USD" : undefined
	try {
		// through formatNumber, which writes compact money where the engine won't (Android)
		return formatNumber(value, locale, { notation: "compact", maximumFractionDigits: 1, ...(currency === undefined ? {} : { style: "currency", currency }) })
	} catch {
		return formatValue(field, value, locale)
	}
}

/** The placements still needed: a card's holds until the app's order shows it there. */
export const heldPlacements = (state: BoardState, props: BoardProps, layout: BoardLayout) =>
	state.placed.filter(({ item, before }) => {
		const card = layout.byId.get(item)
		if (card === undefined) return false
		const column = props.records.filter(
			(i) => groupValue(i.values[layout.groupBy]) === groupValue(shownValue(state, props, card, layout.groupBy)),
		)
		const at = column.findIndex((i) => i.id === item)
		const next = column[at + 1]?.id ?? null
		return next !== before
	})

/** What moving a card asks for: nothing, a new place in its column, or an edit to another column. */
export type BoardMove =
	| { readonly _tag: "None" }
	| {
			readonly _tag: "Reorder"
			readonly placed: BoardState["placed"]
			readonly before: string | null
			/** the sort field it takes from its new neighbours, so the sort keeps it there */
			readonly sorted: ReadonlyArray<Edit>
			readonly said: string
	  }
	| {
			readonly _tag: "Edit"
			readonly placed: BoardState["placed"]
			readonly edit: Edit
			/** a place in the new column, with `reorderable` */
			readonly before: string | null | undefined
			readonly sorted: ReadonlyArray<Edit>
			readonly said: string
	  }

/**
 * Plans moving `item` to the column `to`, before the card `before` (null for the end, undefined for
 * no particular place). `state` is the board's pending edits and placements, already settled; `request`
 * is the id a new edit gets.
 */
export const planMove = (
	state: BoardState,
	props: BoardProps,
	layout: BoardLayout,
	move: { readonly item: string; readonly to: string; readonly before: string | null | undefined; readonly request: string },
): BoardMove => {
	const item = layout.byId.get(move.item)
	const column = layout.columns.find((c) => c.group.value === move.to)
	if (item === undefined || column === undefined || lockedReason(props, item, layout.groupBy) !== undefined) return { _tag: "None" }
	const current = shownValue(state, props, item, layout.groupBy)
	const target = move.before === undefined || props.reorderable !== true ? undefined : move.before
	const placing = target === undefined || target === move.item ? [] : [{ item: move.item, before: target }]
	const placed = [...state.placed.filter((p) => p.item !== move.item), ...placing].slice(-20)
	const view = viewOf(props.view, "board")
	const sorted: ReadonlyArray<Edit> =
		target === undefined
			? []
			: Object.entries(
					sortedDropValues(
						column.items.filter((i) => i.id !== move.item),
						props.fields,
						view.sort,
						{ ...item, values: { ...item.values, ...Object.fromEntries(view.sort.map((s) => [s.key, shownValue(state, props, item, s.key)])) } },
						target,
						props.locale,
					),
				).flatMap(([key, value]) =>
					key === layout.groupBy || lockedReason(props, item, key) !== undefined ? [] : [{ request: `${move.request}:${key}`, item: move.item, key, value }],
				)
	if (groupValue(current) === move.to) {
		return target === undefined ? { _tag: "None" } : { _tag: "Reorder", placed, before: target, sorted, said: `Moved ${recordName(item)}.` }
	}
	const property = layout.property!
	const to = move.to
	// a multi-select column swaps the first choice; others set the value
	const value: Value =
		property.kind === "multiSelect"
			? to === ""
				? []
				: [to, ...(Array.isArray(current) ? current.slice(1) : [])]
			: to === ""
				? null
				: property.kind === "checkbox"
					? to === "true"
					: to
	return {
		_tag: "Edit",
		placed,
		edit: { request: move.request, item: move.item, key: layout.groupBy, value },
		before: target,
		sorted,
		said: `Moved ${recordName(item)} to ${column.group.label}.`,
	}
}

/** The columns `hiddenColumns` leaves out, in the field's order, with the cards each holds: the rail's. */
export const hiddenColumnsOf = (props: BoardProps) => {
	const hidden = props.hiddenColumns ?? []
	const property = props.fields.find((p) => p.key === boardGroupBy(props))
	if (hidden.length === 0 || property === undefined) return []
	const records = filterItems(props.records, viewOf(props.view, "board").filter, props.fields)
	return groupItems(records, property, { all: true, locale: props.locale }).filter((g) => hidden.includes(g.value))
}

/** What a column's menu says, in the reader's words. */
export interface ColumnMenuWords {
	readonly collapse: string
	readonly hide: string
	readonly sortBy: string
	readonly manual: string
	readonly ascending: string
	readonly descending: string
}

const SORT = "column-sort"
const DIRECTION = "column-direction"
const MANUAL = ":manual"

/** A column's menu: fold it (where the board can), hide it (where the app keeps `hiddenColumns`), and the order cards sit in. */
export const columnMenuEntries = (props: BoardProps, words: ColumnMenuWords, options: { readonly collapse: boolean }): ReadonlyArray<MenuEntry> => {
	const groupBy = boardGroupBy(props)
	const sort = viewOf(props.view, "board").sort[0]
	const sortable = props.fields.filter((f) => f.key !== groupBy && f.kind !== "multiSelect" && f.kind !== "relation" && f.kind !== "rollup" && f.kind !== "formula")
	return [
		...(options.collapse ? [{ _tag: "Item" as const, value: "collapse", label: words.collapse }] : []),
		...(props.hiddenColumns !== undefined ? [{ _tag: "Item" as const, value: "hide", label: words.hide }] : []),
		{ _tag: "Separator" as const },
		{
			_tag: "Submenu" as const,
			value: "sort",
			label: words.sortBy,
			entries: [
				{
					_tag: "Radio" as const,
					group: SORT,
					value: sort?.key ?? (props.reorderable === true ? MANUAL : null),
					options: [...(props.reorderable === true ? [{ value: MANUAL, label: words.manual }] : []), ...sortable.map((f) => ({ value: f.key, label: f.label }))],
				},
				...(sort === undefined
					? []
					: [
							{ _tag: "Separator" as const },
							{ _tag: "Radio" as const, group: DIRECTION, value: sort.direction, options: [{ value: "asc", label: words.ascending }, { value: "desc", label: words.descending }] },
						]),
			],
		},
	]
}

/** What a pick in a column's menu asks for. */
export const columnMenuPick = (props: BoardProps, event: typeof MenuEvents.Type): { readonly _tag: "Collapse" } | { readonly _tag: "Hide" } | { readonly _tag: "View"; readonly view: View } | null => {
	if (event._tag === "RequestedPick") return event.value === "collapse" ? { _tag: "Collapse" } : event.value === "hide" ? { _tag: "Hide" } : null
	if (event._tag !== "RequestedPickRadio") return null
	const view = viewOf(props.view, "board")
	const first = view.sort[0]
	if (event.group === SORT) return { _tag: "View", view: { ...view, sort: event.value === MANUAL ? [] : [{ key: event.value, direction: first?.key === event.value ? first.direction : "asc" }] } }
	if (event.group === DIRECTION && first !== undefined) return { _tag: "View", view: { ...view, sort: [{ key: first.key, direction: event.value === "desc" ? "desc" : "asc" }] } }
	return null
}
