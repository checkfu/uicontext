import { Command, Component, Mount, UiSchema } from "@effect/ui"
import { Html, HtmlCommand } from "@effect/ui/html"
import { Menu, VirtualList, VirtualListScrollTo } from "@effect/ui-kit"
import * as stylex from "@stylexjs/stylex"
import { Effect, Schema, Stream } from "effect"
import * as Agent from "../agent/Agent.ts"
import { buttonStyle } from "../Button.ts"
import { GlyphView } from "../Glyph.ts"
import { EmptyState } from "../Layout.ts"
import { Popover, PopoverTrigger } from "../Popover.ts"
import { sx } from "../Sx.ts"
import { color, font, motion, radius, shadow, space } from "../tokens.stylex.ts"
import { RestoreCollectionFocus } from "./CollectionFocus.ts"
import {
	BusyMark,
	CellMarks,
	Edit,
	Pill,
	formatValue,
	type Group,
	groupItems,
	inputText,
	invalidValue,
	Item,
	ItemAction,
	isEmpty,
	Outcome,
	optionOf,
	parseInput,
	Property,
	type PropertyKind,
	prunePending,
	readValue,
	refusals,
	sameValue,
	shownEdit,
	Sort,
	sortItems,
	TITLE,
	Value,
	ValueView,
} from "./Property.ts"
import { makeRequestNonce } from "./RequestNonce.ts"

// K-TABLE: a data grid of typed columns. A real <table> in the WAI-ARIA grid pattern: one Tab
// stop, arrows move between cells (the header row included), Enter or F2 edits, typing starts an
// edit, Delete clears, Escape cancels. Mod+C copies a cell, and pasting fills a block of cells from
// tab-separated text, one request per cell. Only the rows near the visible part are rendered.
//
// The row number and the title stay put while the rest scrolls sideways. Cells say who filled them
// (an agent's ✦, a dot for anything else not typed here), shimmer while an agent fills them, show
// a dot when their inputs changed, and can carry a button ("Run agent", "Retry"). An edit is a
// request, as in K-LIST: the cell shows the new value at once, and a refusal puts the old one back.

export const TableColumn = Schema.Struct({
	key: Schema.String,
	/** in pixels; a width by the property's kind when absent */
	width: Schema.optional(Schema.Number),
})
export type TableColumn = typeof TableColumn.Type

export const TableProps = Schema.Struct({
	/** the table's accessible name: "Tasks" */
	label: Schema.String,
	/** this table's id for agents, unique on the page; `table:<label>` by default */
	agentId: Schema.optional(Schema.String),
	items: Schema.Array(Item),
	properties: Schema.Array(Property),
	/** the columns after the title, in order; every property by default */
	columns: Schema.optional(Schema.Array(TableColumn)),
	/** the first, frozen column: the item's title. `editable` makes it a text cell */
	title: Schema.optional(
		Schema.Struct({
			label: Schema.String,
			width: Schema.optional(Schema.Number),
			editable: Schema.optional(Schema.Boolean),
		}),
	),
	/** a property key to group the rows by, in its choices' order: a header row per group, collapsible */
	groupBy: Schema.optional(Schema.NullOr(Schema.String)),
	/** the row order; the items' own order when absent. Clicking a header asks for a new one */
	sort: Schema.optional(Schema.NullOr(Sort)),
	/** a checkbox per row and the action bar; true by default */
	selectable: Schema.optional(Schema.Boolean),
	actions: Schema.optional(Schema.Array(ItemAction)),
	/** an "add row" button with this label, emitting `RequestedCreate`; absent hides it (a synced table) */
	create: Schema.optional(Schema.String),
	/** each row gets an open button, and Enter on a read-only title opens it */
	openable: Schema.optional(Schema.Boolean),
	/** column edges can be dragged, or moved with Alt+Arrow keys on a header */
	resizable: Schema.optional(Schema.Boolean),
	/** a "+" header after the last column, emitting `RequestedAddColumn`: its label, "Add a field" */
	addColumn: Schema.optional(Schema.String),
	/** a menu on each header ("Edit field", "Hide", "Delete field"), emitting `RequestedColumnAction` */
	columnActions: Schema.optional(Schema.Array(ItemAction)),
	/** why nothing here can be edited: "You can view this table, not edit it" */
	readOnly: Schema.optional(Schema.String),
	loading: Schema.optional(Schema.Boolean),
	empty: Schema.optional(Schema.Struct({ title: Schema.String, hint: Schema.optional(Schema.String) })),
	outcomes: Schema.optional(Schema.Array(Outcome)),
	/** a sentence about the last bulk action or a table-level refusal */
	notice: Schema.optional(Schema.NullOr(Schema.String)),
	/** a row's height in pixels; 32 by default */
	rowHeight: Schema.optional(Schema.Number),
	locale: Schema.optional(Schema.String),
})
export type TableProps = typeof TableProps.Type

const Focus = Schema.Struct({ item: Schema.String, key: Schema.String })

export const TableModel = Schema.Struct({
	nonce: Schema.String,
	seq: Schema.Number,
	focus: Schema.NullOr(Focus),
	selected: Schema.Array(Schema.String),
	anchor: Schema.NullOr(Schema.String),
	editing: Schema.NullOr(Focus),
	draft: Schema.String,
	query: Schema.String,
	pending: Schema.Array(Edit),
	dismissed: Schema.Array(Schema.String),
	scroll: Schema.NullOr(VirtualListScrollTo),
	/** widths the person set here, by column key */
	widths: Schema.Record(Schema.String, Schema.Number),
	resizing: Schema.NullOr(Schema.Struct({ key: Schema.String, x: Schema.Number, base: Schema.Number })),
	/** the press began on the cell that already had focus, so its click edits */
	armed: Schema.Boolean,
	/** the column whose menu is open */
	columnMenu: Schema.NullOr(Schema.String),
	/** the groups folded away, by value */
	collapsed: Schema.Array(Schema.String),
})
export type TableModel = typeof TableModel.Type

export const TableMessage = UiSchema.TaggedEnum({
	FocusedCell: { item: Schema.String, key: Schema.String },
	PressedCell: { item: Schema.String, key: Schema.String },
	ClickedCell: { item: Schema.String, key: Schema.String },
	DoubleClickedCell: { item: Schema.String, key: Schema.String },
	PressedKey: { key: Schema.String, shift: Schema.Boolean, alt: Schema.Boolean, mod: Schema.Boolean },
	ClickedSelect: { item: Schema.String, shift: Schema.Boolean },
	ClickedSelectAll: {},
	RequestedSelection: { items: Schema.Array(Schema.String) },
	ClickedClearSelection: {},
	ClickedAction: { action: Schema.String },
	ActivatedRow: { item: Schema.String },
	ClickedHeader: { key: Schema.String },
	ClickedSort: { key: Schema.String, direction: Schema.NullOr(Schema.Literals(["asc", "desc"])) },
	ClickedCellAction: { item: Schema.String, key: Schema.String, action: Schema.String },
	CommittedEdit: { item: Schema.String, key: Schema.String, value: Value },
	UpdatedDraft: { text: Schema.String },
	SubmittedDraft: {},
	PressedEditorKey: { key: Schema.String, shift: Schema.Boolean },
	BlurredEditor: {},
	RequestedCloseEditor: {},
	PickedEditorOption: { value: Schema.String, checked: Schema.optional(Schema.Boolean) },
	RequestedEditorQuery: { query: Schema.String },
	ClickedDismissRefusal: { request: Schema.String },
	ClickedCreate: { group: Schema.optional(Schema.NullOr(Schema.String)) },
	ToggledGroup: { group: Schema.String },
	PastedText: { text: Schema.String },
	PressedResize: { key: Schema.String, x: Schema.Number },
	ClickedAddColumn: {},
	ToggledColumnMenu: { key: Schema.String, open: Schema.Boolean },
	ClickedColumnAction: { key: Schema.String, action: Schema.String },
	MovedResize: { x: Schema.Number },
	ReleasedResize: {},
	CompletedFocus: { found: Schema.Boolean, item: Schema.String, key: Schema.String, retry: Schema.Number },
	CompletedWaitForPaint: { item: Schema.String, key: Schema.String, retry: Schema.Number },
})
export type TableMessage = typeof TableMessage.Type

export const TableEvents = UiSchema.TaggedEnum({
	/** one cell's new value; answer through `outcomes` with the same `request` */
	RequestedEdit: { request: Schema.String, item: Schema.String, key: Schema.String, value: Value },
	RequestedOpen: { item: Schema.String },
	RequestedAction: { action: Schema.String, items: Schema.Array(Schema.String) },
	/** a new row; `group` is the group's value when it was added from a group's header ("" for the empty group) */
	RequestedCreate: { group: Schema.optional(Schema.NullOr(Schema.String)) },
	/** the person asked for this order (null: the items' own order); pass it back as `sort` */
	RequestedSort: { sort: Schema.NullOr(Sort) },
	/** a cell's button: "Run agent", "Retry", a button field's press */
	RequestedCellAction: { item: Schema.String, key: Schema.String, action: Schema.String },
	/** a column's new width, to keep with the view if the app wants to */
	ResizedColumn: { key: Schema.String, width: Schema.Number },
	RequestedAddColumn: {},
	/** one of `columnActions` on a column (title for the first) */
	RequestedColumnAction: { key: Schema.String, action: Schema.String },
	Selected: { items: Schema.Array(Schema.String) },
})
export type TableEvents = typeof TableEvents.Type

const NONE = ":none"
/** the header row's id, for focus */
const HEADER = ":header"
const LEAD = 64
const MIN_WIDTH = 72
const ADD_WIDTH = 44
const GROUP_HEIGHT = 36
const MAX_WIDTH = 800

const defaultWidth: Record<PropertyKind, number> = {
	text: 220,
	number: 110,
	date: 130,
	select: 150,
	multiSelect: 200,
	person: 170,
	checkbox: 96,
	url: 200,
}

const kindMark: Record<PropertyKind, string> = {
	text: "Aa",
	number: "#",
	date: "◷",
	select: "◉",
	multiSelect: "☰",
	person: "@",
	checkbox: "☑",
	url: "↗",
}

// --- layout ----------------------------------------------------------------------------------------

interface Column {
	readonly key: string
	readonly property: Property
	readonly width: number
}

type Entry =
	| { readonly _tag: "Group"; readonly group: Group; readonly collapsed: boolean }
	| { readonly _tag: "Row"; readonly item: Item }

interface Layout {
	/** what the body shows, in order: group headers and the rows of open groups */
	readonly entries: ReadonlyArray<Entry>
	/** an entry's index, by row id or group key */
	readonly at: ReadonlyMap<string, number>
	/** the rows the body shows, in order, for paste */
	readonly visible: ReadonlyArray<Item>
	readonly grouped: Property | undefined
	/** every row, in display order, folded ones included */
	readonly order: ReadonlyArray<Item>
	/** a row's number, counted within its group */
	readonly numbers: ReadonlyMap<string, number>
	readonly keys: ReadonlyArray<string>
	readonly byId: ReadonlyMap<string, Item>
	readonly index: ReadonlyMap<string, number>
	/** the title first, then the columns */
	readonly columns: ReadonlyArray<Column>
	readonly cells: ReadonlyArray<string>
}

const rowKey = (id: string) => `r:${id}`
const groupKey = (value: string) => `g:${value}`
const isGroupKey = (key: string) => key.startsWith("g:")

const layouts = new WeakMap<
	ReadonlyArray<Item>,
	{ readonly key: string; readonly properties: ReadonlyArray<Property>; readonly layout: Layout }
>()

const titlePropertyOf = (props: TableProps): Property => ({
	key: TITLE,
	label: props.title?.label ?? "Name",
	kind: "text",
	empty: "Untitled",
})

const layoutOf = (props: TableProps, collapsed: ReadonlyArray<string>): Layout => {
	const cacheKey = JSON.stringify([
		props.sort,
		props.columns,
		props.title,
		props.locale,
		props.properties.length,
		props.groupBy,
		collapsed,
	])
	const cached = layouts.get(props.items)
	if (cached !== undefined && cached.key === cacheKey && cached.properties === props.properties) return cached.layout
	const title: Column = { key: TITLE, property: titlePropertyOf(props), width: props.title?.width ?? 280 }
	const columns = [
		title,
		...(props.columns ?? props.properties.map((p): TableColumn => ({ key: p.key }))).flatMap((column) => {
			const property = props.properties.find((p) => p.key === column.key)
			return property === undefined
				? []
				: [{ key: property.key, property, width: column.width ?? defaultWidth[property.kind] }]
		}),
	]
	const sorted = sortItems(props.items, props.properties, props.sort, props.locale)
	const grouped =
		props.groupBy === null || props.groupBy === undefined
			? undefined
			: props.properties.find((p) => p.key === props.groupBy)
	const entries: Array<Entry> = []
	const order: Array<Item> = []
	if (grouped === undefined) {
		for (const item of sorted) {
			entries.push({ _tag: "Row", item })
			order.push(item)
		}
	} else {
		for (const group of groupItems(sorted, grouped, { locale: props.locale })) {
			const closed = collapsed.includes(group.value)
			entries.push({ _tag: "Group", group, collapsed: closed })
			for (const item of group.items) {
				order.push(item)
				if (!closed) entries.push({ _tag: "Row", item })
			}
		}
	}
	const keys = entries.map((e) => (e._tag === "Group" ? groupKey(e.group.value) : rowKey(e.item.id)))
	const numbers = new Map<string, number>()
	let count = 0
	for (const item of grouped === undefined ? order : []) numbers.set(item.id, ++count)
	if (grouped !== undefined) {
		for (const group of groupItems(sorted, grouped, { locale: props.locale })) {
			group.items.forEach((item, n) => numbers.set(item.id, n + 1))
		}
	}
	const layout: Layout = {
		entries,
		at: new Map(entries.map((e, n) => [e._tag === "Group" ? groupKey(e.group.value) : e.item.id, n])),
		visible: entries.flatMap((e) => (e._tag === "Row" ? [e.item] : [])),
		grouped,
		order,
		numbers,
		keys,
		byId: new Map(props.items.map((i) => [i.id, i])),
		index: new Map(order.map((i, n) => [i.id, n])),
		columns,
		cells: columns.map((c) => c.key),
	}
	layouts.set(props.items, { key: cacheKey, properties: props.properties, layout })
	return layout
}

const effectiveFocus = (layout: Layout, focus: TableModel["focus"]): NonNullable<TableModel["focus"]> => {
	if (focus !== null && (focus.item === HEADER || layout.at.has(focus.item))) {
		return layout.cells.includes(focus.key) ? focus : { item: focus.item, key: TITLE }
	}
	const first = layout.entries[0]
	return {
		item: first === undefined ? HEADER : first._tag === "Group" ? groupKey(first.group.value) : first.item.id,
		key: TITLE,
	}
}

const propertyOf = (props: TableProps, key: string): Property | undefined =>
	key === TITLE ? titlePropertyOf(props) : props.properties.find((p) => p.key === key)

/** Why a cell can't be edited, or undefined when it can. */
const lockedReason = (props: TableProps, item: Item, key: string): string | undefined => {
	if (props.readOnly !== undefined) return props.readOnly
	if (key === TITLE) return props.title?.editable === true ? item.locked : "The title is edited on the item's page."
	const property = propertyOf(props, key)
	if (property === undefined) return `There's no column ${key}.`
	return item.locked ?? property.readOnly ?? item.cells?.[key]?.locked
}

const menuKind = (property: Property) =>
	property.kind === "select" || property.kind === "person" || property.kind === "multiSelect"

const shownValue = (model: TableModel, props: TableProps, item: Item, key: string): Value => {
	const shown = shownEdit(model.pending, props.outcomes, item, key)
	return shown._tag === "Pending" ? shown.value : readValue(item, key)
}

const visibleSelection = (model: TableModel, layout: Layout) => model.selected.filter((id) => layout.byId.has(id))

const widthOf = (model: TableModel, column: Column) => model.widths[column.key] ?? column.width

/** Reads pasted text as a value of the property's kind: choices by label or value, lists by comma. */
const pastedValue = (property: Property, text: string): Value => {
	const trimmed = text.trim()
	if (trimmed === "") return null
	const choice = (t: string) =>
		property.options?.find((o) => o.value === t || o.label.toLowerCase() === t.toLowerCase())?.value ?? t
	switch (property.kind) {
		case "select":
		case "person":
			return choice(trimmed)
		case "multiSelect":
			return trimmed
				.split(",")
				.map((t) => t.trim())
				.filter((t) => t !== "")
				.map(choice)
		case "checkbox":
			return ["true", "yes", "1", "✓", "x", "checked"].includes(trimmed.toLowerCase())
		default:
			return parseInput(property, text)
	}
}

// --- commands and mounts ----------------------------------------------------------------------------

const Cell = Html.ref("Table.cell", "td")
const Header = Html.ref("Table.header", "th")
const Editor = Html.ref("Table.editor", "input")
const cellRef = (item: string, key: string) => Cell.at(`${item}\u0001${key}`)

const focusCell = (item: string, key: string, retry = 0) =>
	isGroupKey(item)
		? HtmlCommand.focus(cellRef(item, ""), ({ found }) => TableMessage.CompletedFocus({ found, item, key, retry }))
		: item === HEADER
			? HtmlCommand.focus(Header.at(key), () => Component.noop)
			: HtmlCommand.focus(cellRef(item, key), ({ found }) => TableMessage.CompletedFocus({ found, item, key, retry }))

const silent = () => Component.noop

const CopyText = Command.make("Table.CopyText", { args: { text: Schema.String } }, ({ text }) =>
	Effect.tryPromise({ try: () => navigator.clipboard.writeText(text), catch: () => "no clipboard" }).pipe(
		Effect.ignore,
		Effect.as(Component.noop),
	),
)

const RevealAddColumn = Mount.make(
	"Table.RevealAddColumn",
	{ args: { columns: Schema.Number } },
	(button: HTMLElement, _args, changes) => {
		const view = button.ownerDocument.defaultView
		const viewport = button.closest("table")?.parentElement ?? null
		if (view === null || viewport === null) return Effect.succeed(Component.noop)
		// The dialog can restore focus in a different commit from the column update.
		return Stream.merge(changes, Stream.fromEventListener(button, "focus")).pipe(
			Stream.runForEach(() =>
				Effect.callback<void>((resume) => {
					const frame = view.requestAnimationFrame(() => {
						if (button.ownerDocument.activeElement === button) {
							const left = viewport.getBoundingClientRect().left + viewport.clientLeft
							const bounds = button.getBoundingClientRect()
							const right = left + viewport.clientWidth
							const offset = bounds.right > right ? bounds.right - right : Math.min(0, bounds.left - left)
							if (offset !== 0) viewport.scrollBy({ left: offset, behavior: "instant" })
						}
						resume(Effect.void)
					})
					return Effect.sync(() => view.cancelAnimationFrame(frame))
				}),
			),
			Effect.as(Component.noop),
		)
	},
)

// --- the agent contract ----------------------------------------------------------------------------

const SNAPSHOT_ROWS = 12

const TableAgent = Agent.contract({
	component: "Table",
	message: TableMessage,
	id: (props: TableProps) => props.agentId ?? `table:${props.label}`,
	label: (_model: TableModel, props) => props.label,
	snapshot: {
		schema: Schema.Struct({
			rows: Schema.Number,
			columns: Schema.Array(
				Schema.Struct({
					key: Schema.String,
					label: Schema.String,
					kind: Schema.String,
					readOnly: Schema.NullOr(Schema.String),
				}),
			),
			sort: Schema.NullOr(Sort),
			shown: Schema.Array(
				Schema.Struct({ id: Schema.String, title: Schema.String, values: Schema.Record(Schema.String, Schema.String) }),
			),
			more: Schema.Number,
			selected: Schema.Array(Schema.String),
			generating: Schema.Number,
			refused: Schema.Array(Schema.Struct({ item: Schema.String, key: Schema.String, message: Schema.String })),
			notice: Schema.NullOr(Schema.String),
			readOnly: Schema.NullOr(Schema.String),
		}),
		from: (model, props) => {
			const layout = layoutOf(props, model.collapsed)
			const columns = layout.columns.slice(1)
			return {
				rows: layout.order.length,
				columns: columns.map((c) => ({
					key: c.key,
					label: c.property.label,
					kind: c.property.kind,
					readOnly: c.property.readOnly ?? null,
				})),
				sort: props.sort ?? null,
				shown: layout.order.slice(0, SNAPSHOT_ROWS).map((item) => ({
					id: item.id,
					title: item.prefix === undefined ? item.title : `${item.prefix} ${item.title}`,
					values: Object.fromEntries(
						columns.map((c) => {
							const state = item.cells?.[c.key]
							const text = formatValue(c.property, shownValue(model, props, item, c.key), props.locale)
							const mark =
								state?.status === "generating"
									? " (being filled)"
									: state?.status === "error"
										? ` (failed: ${state.note ?? "error"})`
										: state?.setBy?.agent === true
											? ` (filled by ${state.setBy.label})`
											: ""
							return [c.key, `${text}${mark}`]
						}),
					),
				})),
				more: Math.max(0, layout.order.length - SNAPSHOT_ROWS),
				selected: visibleSelection(model, layout).slice(0, 50),
				generating: props.items.reduce(
					(n, i) => n + Object.values(i.cells ?? {}).filter((c) => c.status === "generating").length,
					0,
				),
				refused: refusals(model.pending, props.items, props.outcomes).map(({ item, key, message }) => ({
					item,
					key,
					message,
				})),
				notice: props.notice ?? null,
				readOnly: props.readOnly ?? null,
			}
		},
	},
	choices: (_model, props) =>
		props.items.map((i) => ({ value: i.id, label: i.prefix === undefined ? i.title : `${i.prefix} ${i.title}` })),
	actions: {
		CommittedEdit: {
			description:
				"Set one cell. key: a column key (or title when it's editable). value: an option value, a list of them, text, a number, an ISO date, true/false, or null to clear",
			enabled: (_model, props) => props.readOnly === undefined,
			check: (_model, props, message: { readonly item: string; readonly key: string; readonly value: Value }) => {
				const item = props.items.find((i) => i.id === message.item)
				if (item === undefined) return `There's no row ${message.item}.`
				const locked = lockedReason(props, item, message.key)
				if (locked !== undefined) return locked
				return invalidValue(propertyOf(props, message.key)!, message.value)
			},
			settled: (model, props, message: { readonly item: string; readonly key: string }) =>
				shownEdit(
					model.pending,
					props.outcomes,
					props.items.find((i) => i.id === message.item),
					message.key,
				)._tag !== "Pending",
		},
		ClickedCellAction: {
			description: "Press a cell's button, such as Run agent or Retry (see the cell's action in the page)",
			check: (_model, props, message: { readonly item: string; readonly key: string; readonly action: string }) =>
				props.items.find((i) => i.id === message.item)?.cells?.[message.key]?.action?.id === message.action
					? undefined
					: `That cell has no ${message.action} button.`,
		},
		RequestedSelection: {
			description: "Select rows by id, replacing the selection ([] clears it)",
			enabled: (_model, props) => props.selectable !== false,
			check: (_model, props, message: { readonly items: ReadonlyArray<string> }) => {
				const missing = message.items.filter((id) => !props.items.some((i) => i.id === id))
				return missing.length === 0 ? undefined : `No rows ${missing.join(", ")}.`
			},
		},
		ClickedAction: {
			description: "Run one of the table's actions on the selected rows; destructive ones name the selection as the target",
			enabled: (model, props) => model.selected.length > 0 && (props.actions ?? []).length > 0,
			check: (_model, props, message: { readonly action: string }) =>
				(props.actions ?? []).some((a) => a.id === message.action)
					? undefined
					: `${message.action} isn't one of this table's actions.`,
			// one message for every action: destructive ones are consequential, and target the selection
			consequential: (_model, props, message: { readonly action: string }) =>
				(props.actions ?? []).find((a) => a.id === message.action)?.consequential === true,
			confirmationTitle: (_model, props, message: { readonly action: string }) =>
				props.actions?.find((action) => action.id === message.action)?.label,
			targetOf: (model, props) => ({ selected: visibleSelection(model, layoutOf(props, model.collapsed)) }),
		},
		ClickedSort: {
			description: "Order the rows by a column key (or title), asc or desc; direction null drops the order",
			check: (_model, props, message: { readonly key: string }) =>
				propertyOf(props, message.key) === undefined ? `There's no column ${message.key}.` : undefined,
		},
		ActivatedRow: {
			description: "Open a row",
			enabled: (_model, props) => props.openable === true,
			check: (_model, props, message: { readonly item: string }) =>
				props.items.some((i) => i.id === message.item) ? undefined : `There's no row ${message.item}.`,
		},
		ClickedCreate: {
			description: "Add a row",
			enabled: (_model, props) => props.create !== undefined && props.readOnly === undefined,
		},
		ClickedAddColumn: {
			description: "Start adding a column",
			enabled: (_model, props) => props.addColumn !== undefined && props.readOnly === undefined,
		},
		ClickedColumnAction: {
			description: "Run one of a column's actions (key: a column key, or title); destructive ones name the column",
			enabled: (_model, props) => (props.columnActions ?? []).length > 0,
			check: (_model, props, message: { readonly key: string; readonly action: string }) =>
				propertyOf(props, message.key) === undefined
					? `There's no column ${message.key}.`
					: (props.columnActions ?? []).some((a) => a.id === message.action)
						? undefined
						: `${message.action} isn't one of the columns' actions.`,
			consequential: (_model, props, message: { readonly action: string }) =>
				(props.columnActions ?? []).some((a) => a.id === message.action && a.consequential === true),
			confirmationTitle: (_model, props, message: { readonly action: string }) =>
				props.columnActions?.find((action) => action.id === message.action)?.label,
			targetOf: (_model, _props, message: { readonly key: string }) => ({ column: message.key }),
		},
	},
})

// --- styles ----------------------------------------------------------------------------------------------

const menuEnter = stylex.keyframes({ from: { opacity: 0, transform: "translateY(-4px) scale(0.98)" } })

const styles = stylex.create({
	root: {
		display: "flex",
		flexDirection: "column",
		height: "100%",
		minHeight: 0,
		color: color.fg,
		fontSize: font.base,
		backgroundColor: color.panel,
	},
	bar: {
		display: "flex",
		alignItems: "center",
		flexWrap: "wrap",
		gap: space.sm,
		minHeight: 36,
		paddingInline: space.lg,
		paddingBlock: space.xs,
		borderBottomWidth: 1,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
		fontSize: font.sm,
		color: color.muted,
	},
	barCount: { fontWeight: 500, color: color.fg, marginInlineEnd: space.sm },
	notice: { color: color.danger, fontSize: font.sm },
	refusal: {
		display: "inline-flex",
		alignItems: "center",
		gap: space.xs,
		paddingInline: space.sm,
		paddingBlock: space.xxs,
		borderRadius: radius.full,
		backgroundColor: `color-mix(in srgb, ${color.danger} 12%, transparent)`,
		color: color.danger,
		fontSize: font.sm,
	},
	dismiss: {
		borderWidth: 0,
		padding: 0,
		backgroundColor: "transparent",
		color: "inherit",
		cursor: "pointer",
		fontSize: font.sm,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	viewport: {
		position: "relative",
		flexGrow: 1,
		minHeight: 0,
		overflow: "auto",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		outlineOffset: -2,
	},
	table: {
		tableLayout: "fixed",
		borderCollapse: "separate",
		borderSpacing: 0,
		fontVariantNumeric: "tabular-nums",
	},
	width: (pixels: string) => ({ width: pixels }),
	th: {
		position: "sticky",
		top: 0,
		zIndex: 2,
		boxSizing: "border-box",
		height: 32,
		paddingInline: space.md,
		textAlign: "start",
		fontWeight: 500,
		fontSize: font.sm,
		color: color.muted,
		whiteSpace: "nowrap",
		overflow: "hidden",
		backgroundColor: color.panel,
		borderBottomWidth: 1,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
		borderInlineEndWidth: 1,
		borderInlineEndStyle: "solid",
		borderInlineEndColor: color.line,
		userSelect: "none",
		cursor: "default",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		outlineOffset: -2,
	},
	thInner: { display: "flex", alignItems: "center", gap: space.sm, minWidth: 0 },
	thLabel: { flexGrow: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis" },
	kind: { flexShrink: 0, width: 14, color: color.faint, fontSize: font.xs, textAlign: "center" },
	sortMark: { flexShrink: 0, color: color.fg, fontSize: font.xs },
	locked: { flexShrink: 0, color: color.faint, fontSize: font.xs },
	frozenLead: { position: "sticky", left: 0, zIndex: 1 },
	frozenTitle: {
		position: "sticky",
		left: LEAD,
		zIndex: 1,
		boxShadow: `1px 0 0 ${color.line}`,
	},
	thFrozen: { zIndex: 3 },
	resizer: {
		position: "absolute",
		top: 0,
		bottom: 0,
		right: -3,
		width: 6,
		zIndex: 1,
		cursor: "col-resize",
		touchAction: "none",
		backgroundColor: { default: "transparent", ":hover": color.lineStrong },
	},
	headerMenu: {
		flexShrink: 0,
		width: 20,
		height: 20,
		padding: 0,
		borderWidth: 0,
		borderRadius: radius.sm,
		backgroundColor: { default: "transparent", ":hover": color.selected },
		color: color.faint,
		fontSize: font.xs,
		cursor: "pointer",
		opacity: {
			default: 0,
			":focus-visible": 1,
			[stylex.when.ancestor(":hover")]: 1,
			[stylex.when.ancestor(":focus-within")]: 1,
		},
	},
	menuAction: {
		display: "flex",
		alignItems: "center",
		width: "100%",
		height: 32,
		paddingInline: space.md,
		borderWidth: 0,
		borderRadius: radius.sm,
		backgroundColor: { default: "transparent", ":hover": color.hover, ":focus-visible": color.hover },
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.sm,
		textAlign: "start",
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		outlineOffset: -2,
	},
	menuDanger: { color: color.danger },
	addColumn: { padding: 0, textAlign: "center" },
	addColumnButton: {
		width: "100%",
		height: "100%",
		padding: 0,
		borderWidth: 0,
		backgroundColor: { default: "transparent", ":hover": color.hover },
		color: { default: color.faint, ":hover": color.fg },
		fontSize: font.lg,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		outlineOffset: -2,
	},
	groupRow: {},
	groupCell: {
		boxSizing: "border-box",
		height: 36,
		padding: 0,
		backgroundColor: { default: color.panel, ":hover": color.hover },
		borderBottomWidth: 1,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
		cursor: "default",
		outline: { default: "none", ":focus": `2px solid ${color.focusRing}` },
		outlineOffset: -2,
	},
	groupInner: {
		position: "sticky",
		left: 0,
		display: "inline-flex",
		alignItems: "center",
		gap: space.sm,
		height: "100%",
		paddingInline: space.lg,
		fontSize: font.sm,
		fontWeight: 500,
	},
	chevron: { width: 12, color: color.faint, fontSize: font.xs, transitionProperty: "rotate", transitionDuration: motion.fast },
	chevronClosed: { rotate: "-90deg" },
	groupCount: { color: color.faint, fontWeight: 400, fontVariantNumeric: "tabular-nums" },
	groupAdd: {
		width: 24,
		height: 24,
		padding: 0,
		borderWidth: 0,
		borderRadius: radius.md,
		backgroundColor: { default: "transparent", ":hover": color.selected },
		color: color.muted,
		fontSize: font.base,
		cursor: "pointer",
	},
	resizerActive: { backgroundColor: color.focusRing },
	row: {
		backgroundColor: { default: color.panel, ":hover": color.hover },
	},
	rowSelected: { backgroundColor: color.selected },
	td: {
		boxSizing: "border-box",
		height: 32,
		maxWidth: 0,
		paddingInline: space.md,
		paddingBlock: 0,
		whiteSpace: "nowrap",
		overflow: "hidden",
		textOverflow: "ellipsis",
		backgroundColor: "inherit",
		borderBottomWidth: 1,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
		borderInlineEndWidth: 1,
		borderInlineEndStyle: "solid",
		borderInlineEndColor: color.line,
		cursor: "default",
		outline: { default: "none", ":focus": `2px solid ${color.focusRing}` },
		outlineOffset: -2,
	},
	tdEditing: { paddingInline: 0, outline: { default: "none", ":focus": "2px solid transparent" } },
	tdPending: { color: color.muted },
	tdRefused: { boxShadow: `inset 0 0 0 1px ${color.danger}` },
	tdChanged: {
		animationName: { default: stylex.keyframes({
			from: { backgroundColor: `color-mix(in srgb, ${color.info} 14%, transparent)` },
			to: { backgroundColor: "transparent" },
		}), "@media (prefers-reduced-motion: reduce)": "none" },
		animationDuration: "1.6s",
		animationTimingFunction: "ease-out",
	},
	tdLocked: { color: color.muted },
	cellInner: { display: "flex", alignItems: "center", gap: space.sm, minWidth: 0, height: "100%" },
	cellValue: { flexGrow: 1, minWidth: 0, display: "flex", alignItems: "center", overflow: "hidden" },
	numberCell: { justifyContent: "flex-end" },
	lead: {
		boxSizing: "border-box",
		width: LEAD,
		paddingInline: space.sm,
		color: color.faint,
		fontSize: font.xs,
		textAlign: "start",
	},
	leadInner: { display: "flex", alignItems: "center", justifyContent: "space-between", height: "100%" },
	// the row number and the checkbox share one slot: the checkbox shows on hover, focus or selection
	slot: { display: "grid", placeItems: "center", width: 22 },
	slotPart: { gridRow: "1", gridColumn: "1" },
	rowNumber: {
		opacity: {
			default: 1,
			[stylex.when.ancestor(":hover")]: 0,
			[stylex.when.ancestor(":focus-within")]: 0,
			[stylex.when.ancestor("[aria-selected=true]")]: 0,
		},
	},
	revealed: {
		opacity: {
			default: 0,
			[stylex.when.ancestor(":hover")]: 1,
			[stylex.when.ancestor(":focus-within")]: 1,
			[stylex.when.ancestor("[aria-selected=true]")]: 1,
		},
	},
	check: { margin: 0, accentColor: color.accent, flexShrink: 0 },
	open: {
		flexShrink: 0,
		width: 18,
		height: 18,
		padding: 0,
		borderWidth: 0,
		borderRadius: radius.sm,
		backgroundColor: { default: "transparent", ":hover": color.hover },
		color: color.muted,
		cursor: "pointer",
		fontSize: font.sm,
	},
	titleText: { fontWeight: 500, overflow: "hidden", textOverflow: "ellipsis", minWidth: 0 },
	prefix: { flexShrink: 0, color: color.faint, fontSize: font.sm },
	cellButton: {
		flexShrink: 0,
		height: 22,
		paddingInline: space.sm,
		borderRadius: radius.sm,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.panel,
		boxShadow: shadow.sm,
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.xs,
		fontWeight: 500,
		cursor: "pointer",
		whiteSpace: "nowrap",
	},
	input: {
		boxSizing: "border-box",
		width: "100%",
		height: "100%",
		margin: 0,
		paddingInline: space.md,
		borderWidth: 2,
		borderStyle: "solid",
		borderColor: color.fg,
		borderRadius: 0,
		backgroundColor: color.panel,
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.base,
		outline: { default: "none", ":focus": "2px solid transparent" },
	},
	form: { display: "contents" },
	trigger: {
		display: "flex",
		alignItems: "center",
		gap: space.xs,
		width: "100%",
		height: "100%",
		padding: 0,
		paddingInline: space.md,
		borderWidth: 2,
		borderStyle: "solid",
		borderColor: color.fg,
		backgroundColor: "transparent",
		color: "inherit",
		font: "inherit",
		outline: { default: "none", ":focus": "2px solid transparent" },
		boxSizing: "border-box",
	},
	addRow: {
		position: "sticky",
		left: 0,
		display: "flex",
		alignItems: "center",
		gap: space.sm,
		width: "max-content",
		height: 32,
		paddingInline: space.lg,
		borderWidth: 0,
		backgroundColor: "transparent",
		color: { default: color.muted, ":hover": color.fg },
		fontFamily: "inherit",
		fontSize: font.sm,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	footer: {
		display: "flex",
		alignItems: "center",
		gap: space.md,
		height: 32,
		paddingInline: space.lg,
		borderTopWidth: 1,
		borderTopStyle: "solid",
		borderTopColor: color.line,
		color: color.faint,
		fontSize: font.xs,
		fontVariantNumeric: "tabular-nums",
	},
	skeleton: {
		height: 10,
		marginBlock: 11,
		borderRadius: radius.sm,
		backgroundColor: color.hover,
	},
	positioner: { margin: 0, padding: 0, borderWidth: 0, backgroundColor: "transparent", outline: { default: "none", ":focus": "2px solid transparent" } },
	menu: {
		// opens with a short fade and lift from the trigger
		animationName: { default: menuEnter, "@media (prefers-reduced-motion: reduce)": "none" },
		animationDuration: "160ms",
		animationTimingFunction: "cubic-bezier(0.22, 1, 0.36, 1)",
		width: 240,
		overflow: "hidden",
		borderRadius: radius.lg,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.overlay,
		color: color.fg,
		boxShadow: shadow.lg,
	},
	menuInput: {
		boxSizing: "border-box",
		width: "100%",
		height: 36,
		paddingInline: space.lg,
		borderWidth: 0,
		borderBottomWidth: 1,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
		backgroundColor: "transparent",
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.base,
		outline: { default: "none", ":focus": "2px solid transparent" },
	},
	menuList: { maxHeight: 280, overflowY: "auto", padding: space.xs },
	menuItem: {
		display: "flex",
		alignItems: "center",
		gap: space.md,
		height: 32,
		paddingInline: space.md,
		borderRadius: radius.sm,
		fontSize: font.sm,
		cursor: "default",
		outline: { default: "none", ":focus": "2px solid transparent" },
		transitionProperty: "background-color",
		transitionDuration: motion.fast,
		backgroundColor: {
			default: "transparent",
			":is([data-highlighted])": color.hover,
		},
	},
	menuItemText: { flexGrow: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	menuCheck: { width: 14, color: color.muted, fontSize: font.sm },
	menuEmpty: { padding: space.md, color: color.faint, fontSize: font.sm },
	live: {
		position: "absolute",
		width: 1,
		height: 1,
		overflow: "hidden",
		clipPath: "inset(50%)",
		whiteSpace: "nowrap",
	},
})

// --- the component ---------------------------------------------------------------------------------------

const HANDLED = new Set([
	"ArrowDown",
	"ArrowUp",
	"ArrowLeft",
	"ArrowRight",
	"PageDown",
	"PageUp",
	"Home",
	"End",
	"Enter",
	"F2",
	" ",
	"Escape",
	"Delete",
	"Backspace",
])

const gridKey = ({ key, shift, alt, ctrl, meta, editable }: Html.KeyPayload) =>
	!editable && (HANDLED.has(key) || (key.length === 1 && !alt))
		? TableMessage.PressedKey({ key, shift, alt, mod: ctrl || meta })
		: undefined

const nextSort = (sort: Sort | null | undefined, key: string): Sort | null =>
	sort?.key !== key ? { key, direction: "asc" } : sort.direction === "asc" ? { key, direction: "desc" } : null

export const Table = Html.component({
	name: "Table",
	props: TableProps,
	model: TableModel,
	message: TableMessage,
	events: TableEvents,
	restore: (model) => ({
		...model,
		nonce: makeRequestNonce(),
		editing: null,
		draft: "",
		query: "",
		scroll: null,
		resizing: null,
		armed: false,
	}),
}).make({
	init: () => ({
		nonce: makeRequestNonce(),
		seq: 0,
		focus: null,
		selected: [],
		anchor: null,
		editing: null,
		draft: "",
		query: "",
		pending: [],
		dismissed: [],
		scroll: null,
		widths: {},
		resizing: null,
		armed: false,
		columnMenu: null,
		collapsed: [],
	}),
	subscriptions: ($) => [TableAgent($)],
	update: ($, message) => {
		const props = $.props
		const model = $.model
		const layout = layoutOf(props, model.collapsed)
		const pending = prunePending(model.pending, props.items, props.outcomes, model.dismissed)
		const editable = (itemId: string, key: string) => {
			const item = layout.byId.get(itemId)
			return item !== undefined && propertyOf(props, key) !== undefined && lockedReason(props, item, key) === undefined
		}

		/** the new values of several cells, one request each; cells that refuse or don't change are skipped */
		const commitMany = (
			edits: ReadonlyArray<{ readonly item: string; readonly key: string; readonly value: Value }>,
			close: boolean,
		) => {
			let seq = model.seq
			const next: Array<Edit> = []
			for (const e of edits) {
				const item = layout.byId.get(e.item)
				const property = propertyOf(props, e.key)
				if (item === undefined || property === undefined || !editable(e.item, e.key)) continue
				if (invalidValue(property, e.value) !== undefined) continue
				if (sameValue(shownValue(model, props, item, e.key), e.value)) continue
				next.push({ request: `${model.nonce}.${seq}`, item: e.item, key: e.key, value: e.value })
				seq++
			}
			const closed = close ? { editing: null, draft: "", query: "" } : {}
			let step = $.evolve({ ...closed, seq, pending: [...pending, ...next] })
			for (const e of next) step = step.emit(TableEvents.RequestedEdit(e))
			return step
		}

		const commit = (itemId: string, key: string, value: Value, refocus: boolean) => {
			const step = commitMany([{ item: itemId, key, value }], true)
			return refocus ? step.run(focusCell(itemId, key)) : step
		}

		/** starts editing a cell: the menu for choices, an input for the rest, a toggle for a checkbox */
		const edit = (itemId: string, key: string, typed?: string) => {
			const item = layout.byId.get(itemId)
			const property = propertyOf(props, key)
			if (item === undefined || property === undefined || !editable(itemId, key)) {
				return $.evolve({ focus: { item: itemId, key } })
			}
			if (property.kind === "checkbox") {
				return typed === undefined ? commit(itemId, key, shownValue(model, props, item, key) !== true, false) : $.model
			}
			if (menuKind(property)) {
				return $.evolve({ focus: { item: itemId, key }, editing: { item: itemId, key }, query: typed ?? "" })
			}
			return $.evolve({
				focus: { item: itemId, key },
				editing: { item: itemId, key },
				draft: typed ?? inputText(shownValue(model, props, item, key)),
			}).run(HtmlCommand.focus(Editor, silent))
		}

		const changeSelection = (selected: ReadonlyArray<string>, anchor: string | null) => {
			const next = [...new Set(selected)]
			const step = $.evolve({ selected: next, anchor, pending })
			return sameValue(next, model.selected) ? step : step.emit(TableEvents.Selected({ items: next }))
		}

		const toggleOne = (itemId: string, shift: boolean) => {
			if (props.selectable === false || !layout.byId.has(itemId)) return $.model
			if (shift && model.anchor !== null) {
				const a = layout.index.get(model.anchor) ?? 0
				const b = layout.index.get(itemId) ?? 0
				const span = layout.order.slice(Math.min(a, b), Math.max(a, b) + 1).map((i) => i.id)
				return changeSelection([...model.selected, ...span], model.anchor)
			}
			return model.selected.includes(itemId)
				? changeSelection(
						model.selected.filter((id) => id !== itemId),
						itemId,
					)
				: changeSelection([...model.selected, itemId], itemId)
		}

		/** moves focus to an entry (a row or a group's header; the column header at -1) and a cell */
		const moveTo = (row: number, key: string) => {
			if (row < 0) return $.evolve({ focus: { item: HEADER, key } }).run(focusCell(HEADER, key))
			const entry = layout.entries[Math.min(layout.entries.length - 1, row)]
			if (entry === undefined) return $.model
			const id = entry._tag === "Group" ? groupKey(entry.group.value) : entry.item.id
			return $.evolve({
				focus: { item: id, key },
				scroll: { target: { _tag: "Key", key: layout.keys[layout.at.get(id) ?? 0]! }, align: "nearest", id: model.seq },
				seq: model.seq + 1,
			}).run(focusCell(id, key))
		}

		const toggleGroup = (group: string, open?: boolean) => {
			const closed = model.collapsed.includes(group)
			if (open !== undefined && open === !closed) return $.model
			return $.evolve({ collapsed: closed ? model.collapsed.filter((g) => g !== group) : [...model.collapsed, group] })
		}

		const sortBy = (sort: Sort | null) => $.emit(TableEvents.RequestedSort({ sort }))

		const resizeBy = (key: string, delta: number) => {
			const column = layout.columns.find((c) => c.key === key)
			if (column === undefined || props.resizable !== true) return $.model
			const width = Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, widthOf(model, column) + delta))
			return $.evolve({ widths: { ...model.widths, [key]: width } }).emit(TableEvents.ResizedColumn({ key, width }))
		}

		const runCellAction = (itemId: string, key: string, action: string) =>
			layout.byId.get(itemId)?.cells?.[key]?.action?.id === action
				? $.emit(TableEvents.RequestedCellAction({ item: itemId, key, action }))
				: $.model

		return TableMessage.match(message, {
			FocusedCell: ({ item, key }) =>
				model.focus?.item === item && model.focus.key === key ? $.model : $.evolve({ focus: { item, key } }),
			PressedCell: ({ item, key }) =>
				$.evolve({ armed: model.focus?.item === item && model.focus.key === key && model.editing === null }),
			ClickedCell: ({ item, key }) => (model.armed ? edit(item, key) : $.evolve({ focus: { item, key } })),
			DoubleClickedCell: ({ item, key }) => edit(item, key),
			PressedKey: ({ key, shift, alt, mod }) => {
				const focus = effectiveFocus(layout, model.focus)
				const row = focus.item === HEADER ? -1 : (layout.at.get(focus.item) ?? 0)
				const col = Math.max(0, layout.cells.indexOf(focus.key))
				const onHeader = focus.item === HEADER
				const entry = onHeader ? undefined : layout.entries[row]
				const onGroup = entry?._tag === "Group" ? entry.group.value : undefined
				const item = onHeader || onGroup !== undefined ? undefined : layout.byId.get(focus.item)
				const lastRow = layout.entries.length - 1
				if (mod && key === "a") {
					return props.selectable === false
						? $.model
						: changeSelection(
								layout.order.map((i) => i.id),
								model.anchor,
							)
				}
				if (mod && key === "c") {
					if (item === undefined) return $.model
					const property = propertyOf(props, focus.key)
					return property === undefined
						? $.model
						: $.run(
								CopyText.make({
									text: formatValue(property, shownValue(model, props, item, focus.key), props.locale),
								}),
							)
				}
				if (mod && key === "Enter") {
					const action = item?.cells?.[focus.key]?.action
					return item === undefined || action === undefined ? $.model : runCellAction(item.id, focus.key, action.id)
				}
				switch (key) {
					case "ArrowDown":
						return moveTo(Math.min(lastRow, row + 1), focus.key)
					case "ArrowUp":
						return moveTo(row - 1, focus.key)
					case "ArrowLeft":
					case "ArrowRight": {
						const delta = key === "ArrowRight" ? 1 : -1
						if (onHeader && alt) return resizeBy(focus.key, delta * 16)
						// on a group's header, Left folds it and Right opens it, as a tree does
						if (onGroup !== undefined) return toggleGroup(onGroup, key === "ArrowRight")
						const next = layout.cells[col + delta]
						return next === undefined ? $.model : moveTo(row, next)
					}
					case "PageDown":
					case "PageUp":
						return moveTo(
							Math.max(onHeader ? -1 : 0, Math.min(lastRow, row + (key === "PageDown" ? 10 : -10))),
							focus.key,
						)
					case "Home":
					case "End": {
						const edge = key === "Home" ? layout.cells[0]! : layout.cells.at(-1)!
						return moveTo(mod ? (key === "Home" ? 0 : lastRow) : row, edge)
					}
					case "Enter":
					case "F2": {
						if (onHeader) return key === "Enter" ? sortBy(nextSort(props.sort, focus.key)) : $.model
						if (onGroup !== undefined) return key === "Enter" ? toggleGroup(onGroup) : $.model
						if (item === undefined) return $.model
						if (editable(item.id, focus.key)) return edit(item.id, focus.key)
						const action = item.cells?.[focus.key]?.action
						if (action !== undefined) return runCellAction(item.id, focus.key, action.id)
						return focus.key === TITLE && props.openable === true && key === "Enter"
							? $.emit(TableEvents.RequestedOpen({ item: item.id }))
							: $.model
					}
					case " ": {
						if (item === undefined) return $.model
						if (shift) return toggleOne(item.id, false)
						const property = propertyOf(props, focus.key)
						return property?.kind === "checkbox" ? edit(item.id, focus.key) : $.model
					}
					case "Delete":
					case "Backspace":
						return item === undefined || !editable(item.id, focus.key)
							? $.model
							: commitMany([{ item: item.id, key: focus.key, value: null }], false)
					case "Escape":
						return model.selected.length > 0 ? changeSelection([], null) : $.model
					default:
						// a printable character starts an edit with it, as a spreadsheet does
						return item !== undefined && key.length === 1 && !mod ? edit(item.id, focus.key, key) : $.model
				}
			},
			ClickedSelect: ({ item, shift }) => toggleOne(item, shift),
			ClickedSelectAll: () =>
				changeSelection(model.selected.length === layout.order.length ? [] : layout.order.map((i) => i.id), null),
			RequestedSelection: ({ items }) =>
				props.selectable === false
					? $.model
					: changeSelection(
							items.filter((id) => layout.byId.has(id)),
							items.at(-1) ?? null,
						),
			ClickedClearSelection: () => changeSelection([], null),
			ClickedAction: ({ action }) => {
				const items = visibleSelection(model, layout)
				return items.length === 0 || !(props.actions ?? []).some((a) => a.id === action)
					? $.model
					: $.emit(TableEvents.RequestedAction({ action, items }))
			},
			ActivatedRow: ({ item }) =>
				layout.byId.has(item) && props.openable === true ? $.emit(TableEvents.RequestedOpen({ item })) : $.model,
			ClickedHeader: ({ key }) =>
				model.resizing === null ? sortBy(nextSort(props.sort, key)).evolve({ focus: { item: HEADER, key } }) : $.model,
			ClickedSort: ({ key, direction }) =>
				propertyOf(props, key) === undefined ? $.model : sortBy(direction === null ? null : { key, direction }),
			ClickedCellAction: ({ item, key, action }) => runCellAction(item, key, action),
			CommittedEdit: ({ item, key, value }) => commit(item, key, value, false),
			UpdatedDraft: ({ text }) => $.evolve({ draft: text }),
			SubmittedDraft: () => {
				if (model.editing === null) return $.model
				const property = propertyOf(props, model.editing.key)
				return property === undefined
					? $.evolve({ editing: null })
					: commit(model.editing.item, model.editing.key, parseInput(property, model.draft), true)
			},
			PressedEditorKey: ({ key, shift }) => {
				if (model.editing === null) return $.model
				const { item, key: cell } = model.editing
				if (key === "Escape") return $.evolve({ editing: null, draft: "", query: "" }).run(focusCell(item, cell))
				if (key !== "Tab") return $.model
				// Tab saves and moves to the next cell, as a spreadsheet does
				const property = propertyOf(props, cell)
				const col = layout.cells.indexOf(cell)
				const next = layout.cells[col + (shift ? -1 : 1)] ?? cell
				const step =
					property === undefined || menuKind(property)
						? $.evolve({ editing: null, query: "" })
						: commitMany([{ item, key: cell, value: parseInput(property, model.draft) }], true)
				return step.evolve({ focus: { item, key: next } }).run(focusCell(item, next))
			},
			BlurredEditor: () => {
				if (model.editing === null) return $.model
				const property = propertyOf(props, model.editing.key)
				return property === undefined || menuKind(property)
					? $.model
					: commit(model.editing.item, model.editing.key, parseInput(property, model.draft), false)
			},
			RequestedCloseEditor: () =>
				model.editing === null
					? $.model
					: $.evolve({ editing: null, query: "" }).run(focusCell(model.editing.item, model.editing.key)),
			PickedEditorOption: ({ value, checked }) => {
				if (model.editing === null) return $.model
				const { item: itemId, key } = model.editing
				const item = layout.byId.get(itemId)
				const property = propertyOf(props, key)
				if (item === undefined || property === undefined) return $.evolve({ editing: null })
				if (property.kind === "multiSelect") {
					const current = shownValue(model, props, item, key)
					const list = Array.isArray(current) ? current : []
					const next = checked === false ? list.filter((v) => v !== value) : [...list.filter((v) => v !== value), value]
					return commitMany([{ item: itemId, key, value: next }], false)
				}
				return commit(itemId, key, value === NONE ? null : value, true)
			},
			RequestedEditorQuery: ({ query }) => $.evolve({ query }),
			ClickedDismissRefusal: ({ request }) =>
				$.evolve({
					dismissed: [...model.dismissed.slice(-49), request],
					pending: pending.filter((e) => e.request !== request),
				}),
			ClickedCreate: ({ group }) =>
				props.create === undefined || props.readOnly !== undefined
					? $.model
					: $.emit(TableEvents.RequestedCreate(group === undefined || group === null ? {} : { group })),
			ToggledGroup: ({ group }) => toggleGroup(group),
			PastedText: ({ text }) => {
				if (model.editing !== null || model.focus === null || model.focus.item === HEADER) return $.model
				const row = layout.visible.findIndex((i) => i.id === model.focus!.item)
				const col = layout.cells.indexOf(model.focus.key)
				if (row < 0 || col < 0) return $.model
				const lines = text.replaceAll("\r", "").split("\n")
				if (lines.at(-1) === "") lines.pop()
				const edits = lines.flatMap((line, r) =>
					line.split("\t").flatMap((cell, c) => {
						const item = layout.visible[row + r]
						const key = layout.cells[col + c]
						const property = key === undefined ? undefined : propertyOf(props, key)
						return item === undefined || key === undefined || property === undefined
							? []
							: [{ item: item.id, key, value: pastedValue(property, cell) }]
					}),
				)
				return commitMany(edits, false)
			},
			PressedResize: ({ key, x }) => {
				const column = layout.columns.find((c) => c.key === key)
				return column === undefined || props.resizable !== true
					? $.model
					: $.evolve({ resizing: { key, x, base: widthOf(model, column) } })
			},
			MovedResize: ({ x }) => {
				if (model.resizing === null) return $.model
				const width = Math.round(Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, model.resizing.base + x - model.resizing.x)))
				return $.evolve({ widths: { ...model.widths, [model.resizing.key]: width } })
			},
			ClickedAddColumn: () =>
				props.addColumn === undefined || props.readOnly !== undefined
					? $.model
					: $.emit(TableEvents.RequestedAddColumn()),
			ToggledColumnMenu: ({ key, open }) =>
				open ? $.evolve({ columnMenu: key }) : model.columnMenu === key ? $.evolve({ columnMenu: null }) : $.model,
			ClickedColumnAction: ({ key, action }) =>
				propertyOf(props, key) === undefined || !(props.columnActions ?? []).some((a) => a.id === action)
					? $.model
					: $.evolve({ columnMenu: null }).emit(TableEvents.RequestedColumnAction({ key, action })),
			ReleasedResize: () => {
				if (model.resizing === null) return $.model
				const { key } = model.resizing
				const width = model.widths[key]
				const step = $.evolve({ resizing: null })
				return width === undefined ? step : step.emit(TableEvents.ResizedColumn({ key, width }))
			},
			CompletedFocus: ({ found, item, key, retry }) =>
				found || retry >= 3
					? $.model
					: $.run(HtmlCommand.waitForPaint(() => TableMessage.CompletedWaitForPaint({ item, key, retry: retry + 1 }))),
			CompletedWaitForPaint: ({ item, key, retry }) => $.run(focusCell(item, key, retry)),
		})
	},
	view: (h, model) => {
		const props = h.props
		const layout = layoutOf(props, model.collapsed)
		const columnActions = props.columnActions ?? []
		const hasColumnActions = columnActions.length > 0
		const selectable = props.selectable !== false
		const editorTriggerId = h.id("editor")
		const selected = new Set(visibleSelection(model, layout))
		const refused = refusals(model.pending, props.items, props.outcomes).filter(
			(r) => !model.dismissed.includes(r.request),
		)
		const focus = effectiveFocus(layout, model.focus)
		const editingProperty = model.editing === null ? undefined : propertyOf(props, model.editing.key)
		const editingItem = model.editing === null ? undefined : layout.byId.get(model.editing.item)
		const menuOpen = editingProperty !== undefined && editingItem !== undefined && menuKind(editingProperty)
		const editingValue =
			editingItem === undefined || editingProperty === undefined
				? null
				: shownValue(model, props, editingItem, editingProperty.key)
		const menuOptions = menuOpen ? (editingProperty.options ?? []) : []
		const multi = editingProperty?.kind === "multiSelect"
		const menuItems: ReadonlyArray<{ readonly value: string; readonly label: string; readonly checked?: boolean }> = [
			...(menuOpen && !multi && !isEmpty(editingValue)
				? [{ value: NONE, label: editingProperty.empty ?? `No ${editingProperty.label.toLowerCase()}` }]
				: []),
			...menuOptions.map((o) => ({
				value: o.value,
				label: o.label,
				checked: multi ? Array.isArray(editingValue) && editingValue.includes(o.value) : o.value === editingValue,
			})),
		]
		const widths = [
			LEAD,
			...layout.columns.map((c) => widthOf(model, c)),
			...(props.addColumn === undefined ? [] : [ADD_WIDTH]),
		]
		const tableWidth = widths.reduce((total, width) => total + width, 0)
		const rowHeight = props.rowHeight ?? 32
		const allSelected = selectable && layout.order.length > 0 && selected.size === layout.order.length

		const actionBar =
			selectable && selected.size > 0
				? h.div.attrs({ role: "toolbar", "aria-label": `${props.label}: selected rows`, ...sx(styles.bar) }).children(
						h.span.attrs(sx(styles.barCount)).children(`${selected.size} selected`),
						...(props.actions ?? []).map((a) =>
							h.button
								.key(a.id)
								.attrs({
									type: "button",
									...sx(
										...buttonStyle({
											size: "sm",
											tone: a.tone ?? "neutral",
											emphasis: a.tone === "danger" ? "soft" : "outline",
										}),
									),
								})
								.on("click", TableMessage.ClickedAction({ action: a.id }))
								.children(a.label),
						),
						h.button
							.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })) })
							.on("click", TableMessage.ClickedClearSelection())
							.children("Clear"),
					)
				: null
		const noticeBar =
			(props.notice !== null && props.notice !== undefined) || refused.length > 0
				? h.div.attrs(sx(styles.bar)).children(
						props.notice !== null &&
							props.notice !== undefined &&
							h.span.attrs({ role: "status", ...sx(styles.notice) }).children(props.notice),
						...refused.slice(-3).map((r) => {
							const row = layout.byId.get(r.item)
							return h.span
								.key(r.request)
								.attrs(sx(styles.refusal))
								.children(
									`${row?.prefix ?? row?.title ?? r.item} · ${propertyOf(props, r.key)?.label ?? r.key}: ${r.message}`,
									h.button
										.attrs({ type: "button", "aria-label": "Dismiss", ...sx(styles.dismiss) })
										.on("click", TableMessage.ClickedDismissRefusal({ request: r.request }))
										.children("×"),
								)
						}),
					)
				: null
		const live = h.div
			.attrs({ "aria-live": "polite", ...sx(styles.live) })
			.children(refused.length === 0 ? "" : refused.at(-1)!.message)

		const headerRow = h.tr.attrs({ role: "row", "aria-rowindex": "1" }).children(
			h.th
				.key(":lead")
				.attrs({
					role: "columnheader",
					"aria-label": "Row",
					...sx(styles.th, styles.lead, styles.frozenLead, styles.thFrozen),
				})
				.children(
					selectable &&
						h.input
							.attrs({
								type: "checkbox",
								tabindex: "-1",
								"aria-label": "Select all rows",
								...sx(styles.check),
							})
							.checked(allSelected)
							.on("click", TableMessage.ClickedSelectAll()),
				),
			...layout.columns.map((column, i) => {
				const sorted = props.sort?.key === column.key ? props.sort.direction : null
				const isFocus = focus.item === HEADER && focus.key === column.key
				return h.th
					.key(column.key)
					.ref(Header.at(column.key))
					.attrs({
						role: "columnheader",
						scope: "col",
						tabindex: isFocus ? "0" : "-1",
						"aria-sort": sorted === null ? undefined : sorted === "asc" ? "ascending" : "descending",
						"aria-colindex": String(i + 2),
						"aria-keyshortcuts": hasColumnActions ? "Shift+F10" : undefined,
						title: column.property.readOnly,
						...sx(styles.th, i === 0 && styles.frozenTitle, i === 0 && styles.thFrozen, stylex.defaultMarker()),
					})
					.on("focusin", TableMessage.FocusedCell({ item: HEADER, key: column.key }))
					.on(
						"keydown",
						(press) => {
							const { key, shift, alt, ctrl, meta } = press
							return hasColumnActions && !alt && !ctrl && !meta && (key === "ContextMenu" || (shift && key === "F10"))
								? TableMessage.ToggledColumnMenu({ key: column.key, open: true })
								: gridKey(press)
						},
						{ preventDefault: true },
					)
					.on("click", TableMessage.ClickedHeader({ key: column.key }))
					.children(
						h.span.attrs(sx(styles.thInner)).children(
							h.span.attrs({ "aria-hidden": "true", ...sx(styles.kind) }).children(kindMark[column.property.kind]),
							h.span.attrs(sx(styles.thLabel)).children(column.property.label),
							column.property.readOnly !== undefined &&
								h.span.attrs({ "aria-label": "read-only", ...sx(styles.locked) }).children("🔒︎"),
							sorted !== null &&
								h.span.attrs({ "aria-hidden": "true", ...sx(styles.sortMark) }).children(sorted === "asc" ? "↑" : "↓"),
							hasColumnActions &&
								PopoverTrigger(h, { target: h.id("column-menu", column.key), style: styles.headerMenu })
									.attrs({
										tabindex: "-1",
										"aria-label": `${column.property.label} column menu`,
										"aria-haspopup": "dialog",
										"aria-expanded": String(model.columnMenu === column.key),
										title: "Column menu (Shift+F10)",
									})
									// its own (empty) handler keeps the press from sorting the column; the popover still opens
									.on("click", () => undefined)
									.on("keydown", () => undefined)
									.children("▾"),
						),
						hasColumnActions &&
							Popover(h, {
								id: h.id("column-menu", column.key),
								open: model.columnMenu === column.key,
								onToggle: (open) => TableMessage.ToggledColumnMenu({ key: column.key, open }),
								label: `${column.property.label} column`,
								children: columnActions.map((a, index) =>
									h.button
										.key(a.id)
										.attrs({
											type: "button",
											autofocus: index === 0 ? "" : undefined,
											...sx(styles.menuAction, a.tone === "danger" && styles.menuDanger),
										})
										.on("click", TableMessage.ClickedColumnAction({ key: column.key, action: a.id }))
										.children(a.label),
								),
								// Let these native buttons handle their keys instead of the grid.
							}).on("keydown", () => undefined),
						props.resizable === true &&
							h.span
								.attrs({
									"aria-hidden": "true",
									...sx(styles.resizer, model.resizing?.key === column.key && styles.resizerActive),
								})
								.on("pointerdown", ({ x }) => TableMessage.PressedResize({ key: column.key, x }), {
									capturePointer: true,
									preventDefault: true,
								})
								.on("pointermove", ({ x }) => (model.resizing === null ? undefined : TableMessage.MovedResize({ x })))
								.on("pointerup", TableMessage.ReleasedResize())
								.on("pointercancel", TableMessage.ReleasedResize())
								.on("click", () => undefined),
					)
			}),
			props.addColumn !== undefined &&
				h.th
					.key(":add")
					.attrs({ role: "columnheader", "aria-label": props.addColumn, ...sx(styles.th, styles.addColumn) })
					.children(
						props.readOnly === undefined &&
							h.button
								.attrs({
									type: "button",
									title: props.addColumn,
									"aria-label": props.addColumn,
									...sx(styles.addColumnButton),
								})
								.on("click", TableMessage.ClickedAddColumn())
								// Keep native button activation out of the grid's cell shortcuts.
								.on("keydown", () => undefined)
								.onMount(RevealAddColumn({ columns: layout.columns.length }))
								.children("+"),
					),
		)

		const colgroup = h.colgroup.children(
			...widths.map((width, i) => h.col.key(String(i)).attrs(sx(styles.width(`${width}px`)))),
		)

		if (props.loading === true) {
			return h.div.attrs({ "aria-busy": "true", ...sx(styles.root) }).children(
				h.div.attrs(sx(styles.viewport)).children(
					h.table.attrs({ role: "grid", "aria-label": props.label, "aria-busy": "true", ...sx(styles.table) }).children(
						colgroup,
						h.thead.children(headerRow),
						h.tbody.children(
							...[0, 1, 2, 3, 4, 5].map((r) =>
								h.tr.key(String(r)).children(
									...widths.map((_, c) =>
										h.td
											.key(String(c))
											.attrs(sx(styles.td))
											.children(h.div.attrs(sx(styles.skeleton))),
									),
								),
							),
						),
					),
				),
			)
		}

		const cellView = (item: Item, column: Column, index: number) => {
			const { key, property } = column
			const shown = shownEdit(model.pending, props.outcomes, item, key)
			const value = shown._tag === "Pending" ? shown.value : readValue(item, key)
			const locked = lockedReason(props, item, key)
			const isFocus = focus.item === item.id && focus.key === key
			const editing = model.editing?.item === item.id && model.editing.key === key
			const state = item.cells?.[key]
			const isTitle = key === TITLE
			const display = isTitle
				? [
						item.prefix !== undefined && h.span.attrs(sx(styles.prefix)).children(item.prefix),
						h.span
							.attrs(sx(styles.titleText))
							.children(String(value ?? "") === "" ? (property.empty ?? "") : String(value)),
						item.busy !== undefined && BusyMark(h, item.busy),
					]
				: [ValueView(h, { property, value, locale: props.locale })]
			const name = `${property.label}: ${formatValue(property, value, props.locale) || "empty"}`
			const inner = h.span.attrs(sx(styles.cellInner)).children(
				h.span.attrs(sx(styles.cellValue, property.kind === "number" && styles.numberCell)).children(...display),
				CellMarks(h, state),
				state?.action !== undefined &&
					h.button
						.attrs({ type: "button", tabindex: "-1", ...sx(styles.cellButton) })
						.on("click", TableMessage.ClickedCellAction({ item: item.id, key, action: state.action.id }))
						.children(state.action.label),
			)
			const content =
				editing && menuOpen
					? null
					: editing
						? h.form
								.attrs(sx(styles.form))
								.on("submit", TableMessage.SubmittedDraft())
								.children(
									h.input
										.ref(Editor)
										.attrs({
											// a number is typed as text, so a first "-" or "." survives and no spinner shows
											type: property.kind === "date" ? "date" : property.kind === "url" ? "url" : "text",
											"aria-label": property.label,
											inputmode: property.kind === "number" ? "decimal" : undefined,
											...sx(styles.input),
										})
										.value(model.draft)
										.on("input", ({ value: text }) => TableMessage.UpdatedDraft({ text }))
										.on(
											"keydown",
											({ key: pressed, shift }) =>
												pressed === "Escape" || pressed === "Tab"
													? TableMessage.PressedEditorKey({ key: pressed, shift })
													: undefined,
											{ preventDefault: true },
										)
										.on("blur", TableMessage.BlurredEditor()),
								)
						: property.kind === "checkbox"
							? h.span.attrs(sx(styles.cellInner)).children(
									h.input
										.attrs({
											type: "checkbox",
											tabindex: "-1",
											"aria-label": property.label,
											disabled: locked === undefined ? undefined : "",
											...sx(styles.check),
										})
										.checked(value === true)
										.on("click", TableMessage.DoubleClickedCell({ item: item.id, key })),
									CellMarks(h, state),
								)
							: inner
			return h.td
				.key(key)
				.ref(cellRef(item.id, key))
				.attrs({
					role: isTitle ? "rowheader" : "gridcell",
					tabindex: isFocus && !editing ? "0" : "-1",
					"aria-colindex": String(index + 2),
					"aria-readonly": locked === undefined ? undefined : "true",
					"aria-busy": shown._tag === "Pending" || state?.status === "generating" ? "true" : undefined,
					"aria-invalid": shown._tag === "Refused" ? "true" : undefined,
					title:
						shown._tag === "Refused"
							? shown.message
							: ((state?.changed === undefined ? undefined : `Changed by ${state.changed}`) ??
								state?.note ??
								(locked !== undefined && locked !== props.readOnly ? locked : undefined) ??
								(state?.setBy === undefined ? undefined : `Set by ${state.setBy.label}`)),
					...sx(
						styles.td,
						isTitle && styles.frozenTitle,
						editing && styles.tdEditing,
						shown._tag === "Pending" && styles.tdPending,
						shown._tag === "Refused" && styles.tdRefused,
						state?.changed !== undefined && styles.tdChanged,
						locked !== undefined && !isTitle && styles.tdLocked,
					),
				})
				.on("focusin", TableMessage.FocusedCell({ item: item.id, key }))
				.on("pointerdown", TableMessage.PressedCell({ item: item.id, key }))
				.on("click", TableMessage.ClickedCell({ item: item.id, key }))
				.on("dblclick", TableMessage.DoubleClickedCell({ item: item.id, key }))
				.children(
					editing && menuOpen ? null : content,
					editing && menuOpen ? h.span.attrs({ "aria-label": name }) : null,
				)
		}

		const root = h.div.attrs({ "data-uicontext-collection": "", ...sx(styles.root) }).onMount(RestoreCollectionFocus())
		return root.children(
			actionBar,
			noticeBar,
			live,
			Menu(h, {
				props: {
					open: menuOpen,
					triggerId: menuOpen ? editorTriggerId : null,
					items: menuItems,
					query: model.query,
					autoHighlight: "always",
					side: "bottom",
					align: "start",
					sideOffset: 0,
				},
				onEmit: {
					RequestedOpen: () => undefined,
					RequestedClose: () => TableMessage.RequestedCloseEditor(),
					RequestedQuery: ({ query }) => TableMessage.RequestedEditorQuery({ query }),
					Picked: ({ value, checked }) => TableMessage.PickedEditorOption({ value, checked }),
					Highlighted: () => undefined,
					Settled: () => undefined,
				},
				view: (menu) => {
					const groupView = (entry: Extract<Entry, { _tag: "Group" }>, element: ReturnType<typeof rowElement>) => {
						const { group } = entry
						const id = groupKey(group.value)
						const option = layout.grouped === undefined ? undefined : optionOf(layout.grouped, group.value)
						return element
							.attrs({ "aria-level": "1", "aria-expanded": String(!entry.collapsed), ...sx(styles.groupRow) })
							.children(
								h.td
									.ref(cellRef(id, ""))
									.attrs({
										role: "gridcell",
										colspan: String(widths.length),
										tabindex: focus.item === id ? "0" : "-1",
										"aria-label": `${layout.grouped?.label ?? "Group"}: ${group.label}, ${group.items.length} ${group.items.length === 1 ? "row" : "rows"}`,
										...sx(styles.groupCell),
									})
									.on("focusin", TableMessage.FocusedCell({ item: id, key: focus.key }))
									.on("click", TableMessage.ToggledGroup({ group: group.value }))
									.children(
										h.span.attrs(sx(styles.groupInner)).children(
											h.span
												.attrs({
													"aria-hidden": "true",
													...sx(styles.chevron, entry.collapsed && styles.chevronClosed),
												})
												.children("▾"),
											option?.tone !== undefined
												? Pill(h, option)
												: [group.glyph !== undefined && GlyphView(h, group.glyph), h.span.children(group.label)],
											h.span.attrs(sx(styles.groupCount)).children(String(group.items.length)),
											props.create !== undefined &&
												props.readOnly === undefined &&
												h.button
													.attrs({
														type: "button",
														tabindex: "-1",
														"aria-label": `${props.create} in ${group.label}`,
														title: props.create,
														...sx(styles.groupAdd),
													})
													.on("click", TableMessage.ClickedCreate({ group: group.value }))
													.children("+"),
										),
									),
							)
					}
					const rowView = (item: Item, element: ReturnType<typeof rowElement>) => {
						const isSelected = selected.has(item.id)
						const index = (layout.numbers.get(item.id) ?? 1) - 1
						const cells = layout.columns.map((column, i) => {
							const editingMenu = menuOpen && model.editing?.item === item.id && model.editing.key === column.key
							if (!editingMenu) return cellView(item, column, i)
							const property = column.property
							const value = shownValue(model, props, item, column.key)
							return h.td
								.key(column.key)
								.ref(cellRef(item.id, column.key))
								.attrs({
									role: column.key === TITLE ? "rowheader" : "gridcell",
									tabindex: "-1",
									"aria-colindex": String(i + 2),
									...sx(styles.td, styles.tdEditing, column.key === TITLE && styles.frozenTitle),
								})
								.children(
									menu
										// the id goes on the element passed in: Menu reads it there to match `triggerId`
										.trigger({ element: h.button.attr("id", editorTriggerId) })
										.attrs({
											"aria-label": `${property.label}: ${formatValue(property, value, props.locale) || "empty"}`,
											...sx(styles.trigger),
										})
										.children(ValueView(h, { property, value, locale: props.locale })),
								)
						})
						return element
							.attrs({
								"aria-selected": selectable ? String(isSelected) : undefined,
								"aria-disabled": item.locked === undefined ? undefined : "true",
								"aria-level": layout.grouped === undefined ? undefined : "2",
								...sx(stylex.defaultMarker(), styles.row, isSelected && styles.rowSelected),
							})
							.children(
								h.td
									.key(":lead")
									.attrs({ role: "gridcell", ...sx(styles.td, styles.lead, styles.frozenLead) })
									.children(
										h.span.attrs(sx(styles.leadInner)).children(
											h.span.attrs(sx(styles.slot)).children(
												h.span.attrs(sx(styles.slotPart, selectable && styles.rowNumber)).children(String(index + 1)),
												selectable &&
													h.input
														.attrs({
															type: "checkbox",
															tabindex: "-1",
															"aria-label": `Select ${item.title}`,
															...sx(styles.check, styles.slotPart, styles.revealed),
														})
														.checked(isSelected)
														.on("click", ({ shift }) => TableMessage.ClickedSelect({ item: item.id, shift })),
											),
											props.openable === true &&
												h.button
													.attrs({
														type: "button",
														tabindex: "-1",
														"aria-label": `Open ${item.title}`,
														title: "Open",
														...sx(styles.open, styles.revealed),
													})
													.on("click", TableMessage.ActivatedRow({ item: item.id }))
													.children("⤢"),
										),
									),
								...cells,
							)
					}
					const rowElement = (key: string) => h.tr.key(key)
					const sized = {
						keys: layout.keys,
						itemSize: rowHeight,
						sizes: layout.entries.map((e) => (e._tag === "Group" ? GROUP_HEIGHT : rowHeight)),
						initialCount: 40,
						overscan: 8,
						firstPosition: 2,
						setSize: layout.entries.length + 1,
						measure: false,
					}
					const virtualProps = model.scroll === null ? sized : { ...sized, scrollTo: model.scroll }
					return VirtualList(h, {
						// a new grouping starts at the top, not where the old first row went
						key: `rows:${props.groupBy ?? ""}`,
						props: virtualProps,
						onEmit: { Scrolled: () => undefined },
						view: (virtualList) =>
							virtualList
								.viewport(h.div)
								.attrs(sx(styles.viewport))
								.children(
									virtualList
										.table(h.table)
										.attrs({
											role: layout.grouped === undefined ? "grid" : "treegrid",
											"aria-label": props.label,
											"aria-colcount": String(layout.columns.length + 1),
											"aria-multiselectable": selectable ? "true" : undefined,
											"aria-readonly": props.readOnly === undefined ? undefined : "true",
											...sx(styles.table, styles.width(`${tableWidth}px`)),
										})
										.on("keydown", gridKey, { preventDefault: true })
										.on("paste", ({ text }) => TableMessage.PastedText({ text }))
										.children(
											colgroup,
											h.thead.children(headerRow),
											virtualList.list(h.tbody).children(
												...virtualList.items.map((index) => {
													const entry = layout.entries[index]!
													const element = virtualList.item({ element: rowElement(layout.keys[index]!), index })
													return entry._tag === "Group" ? groupView(entry, element) : rowView(entry.item, element)
												}),
											),
										),
									layout.order.length === 0 &&
										EmptyState(
											h,
											props.empty?.hint === undefined
												? { title: props.empty?.title ?? "No rows" }
												: { title: props.empty.title, hint: props.empty.hint },
										),
									props.create !== undefined &&
										props.readOnly === undefined &&
										h.button
											.attrs({ type: "button", ...sx(styles.addRow) })
											.on("click", TableMessage.ClickedCreate({}))
											// the plus is its own flex item (so the gap shows) and decoration: the name is the label
											.children(h.span.attrs({ "aria-hidden": "true" }).children("+"), h.span.children(props.create)),
									menu
										.positioner(h.div)
										.attrs(sx(styles.positioner))
										.children(
											menu
												.popup(h.div)
												.attrs(sx(styles.menu))
												.children(
													menu.input(h.input).attrs({
														placeholder: editingProperty === undefined ? "" : `${editingProperty.label}…`,
														"aria-label":
															editingProperty === undefined
																? "Filter"
																: `Filter ${editingProperty.label.toLowerCase()}`,
														...sx(styles.menuInput),
													}),
													menu
														.list(h.div)
														.attrs(sx(styles.menuList))
														.children(
															...menuItems.map((mi) => {
																const option = menuOptions.find((o) => o.value === mi.value)
																const body = [
																	option?.glyph !== undefined && GlyphView(h, option.glyph),
																	h.span.attrs(sx(styles.menuItemText)).children(mi.label),
																]
																return multi
																	? menu
																			.checkboxItem({ element: h.div, value: mi.value })
																			.attrs(sx(styles.menuItem))
																			.children(
																				h.span.attrs(sx(styles.menuCheck)).children(
																					menu
																						.checkboxItemIndicator({
																							element: h.span,
																							value: mi.value,
																							keepMounted: false,
																						})
																						?.children("✓"),
																				),
																				...body,
																			)
																	: menu
																			.item({ element: h.div, value: mi.value })
																			.attrs(sx(styles.menuItem))
																			.children(
																				...body,
																				mi.checked === true && h.span.attrs(sx(styles.menuCheck)).children("✓"),
																			)
															}),
															menu.empty(h.div)?.attrs(sx(styles.menuEmpty)).children("No matches"),
														),
												),
										),
								),
					})
				},
			}),
			h.div
				.attrs(sx(styles.footer))
				.children(
					`${new Intl.NumberFormat(props.locale).format(layout.order.length)} ${layout.order.length === 1 ? "row" : "rows"}`,
					props.readOnly !== undefined && h.span.children(`· ${props.readOnly}`),
				),
		)
	},
})
