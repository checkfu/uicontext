import { Command, Component, Mount, UiSchema } from "effect/ui"
import { browserClipboardLayer } from "./BrowserClipboard.ts"
import { writeClipboard } from "./Clipboard.ts"
import { Html, HtmlCommand } from "effect/ui/html"
import { Menu, VirtualList, VirtualListScrollTo } from "effect/ui/kit"
import * as stylex from "@stylexjs/stylex"
import { Effect, Schema, Stream } from "effect"
import * as Agent from "./agent/Agent.ts"
import { Outcome } from "./domain/Outcome.ts"
import {
	FieldShortcut,
	isComputedKind,
	Item,
	Property,
	RecordViewEvents,
	Sort,
	Value,
	type View,
	ViewInput,
	visibleFields,
} from "./domain/Record.ts"
import { GlyphView } from "./Glyph.ts"
import { Popover, PopoverTrigger } from "./Popover.ts"
import { slot } from "./Slot.ts"
import { EmptyState } from "./EmptyState.ts"
import { sx, liveRegion, visuallyHidden } from "./Sx.ts"
import "./Truncated.ts"
import { showToast, ToastProvider } from "./Toast.ts"
import { RestoreCollectionFocus } from "./CollectionFocus.ts"
import { filterItems } from "./Filter.ts"
import { Peek } from "./Peek.ts"
import { calculate, calculationLabels, calculationOf, calculationsFor } from "./domain/Calculation.ts"
import {
	CellMarks,
	choiceValue,
	Edit,
	editorOf,
	fieldLocked,
	formatValue,
	inputText,
	invalidValue,
	ItemAction,
	kindGlyph,
	optionOf,
	parseInput,
	picksMany,
	Pill,
	prunePending,
	readValue,
	refusals,
	sameValue,
	shownEdit,
	TITLE,
	ValueView,
} from "./Property.ts"
import {
	collectionIntent,
	recordName,
	RefusalToasts,
	refusalToasts,
	shortcutTargets,
	untoasted,
	usableShortcuts,
} from "./RecordKeys.ts"
import { makeRequestNonce } from "./RequestNonce.ts"
import { direction, inlineKey } from "./Direction.ts"
import { countLabel, labels, localeOf, localeSource, withLocale } from "./Locale.ts"
import { tableLabels } from "./locale/en/table.ts"
import { copiedText, nextSort, numeric, offersOn, pastedValue, takesText } from "./grid/Columns.ts"
import { CellEditor, Editor } from "./grid/EditorView.ts"
import { AddColumnHeader, LeadHeader, Resizer } from "./grid/Header.ts"
import { gridKey } from "./grid/Keys.ts"
import {
	HEADER,
	leadOf,
	layoutOf,
	effectiveFocus,
	idOf,
	titlePropertyOf,
	titleWidth,
	rowKey,
	groupKey,
	isGroupKey,
	type Column,
	type Entry,
	type Layout,
} from "./grid/Layout.ts"
import { NONE, cellMenu } from "./grid/CellMenu.ts"
import { DataGridMessage } from "./grid/Message.ts"
import { ActionBar, AddRow, CellDisplay, CreateButton, NoticeBar, PeekGlyph } from "./grid/Parts.ts"
import { inserted, styles } from "./grid/Styles.ts"
import { sameSort, tabStopOf, toTop } from "./TabStop.ts"

const { t } = labels(tableLabels)

// Data Grid, the Data Grid: records as rows and fields as typed columns. A real <table> in the
// WAI-ARIA grid pattern: one Tab stop, arrows move between cells (the header row included), Enter
// or F2 edits, typing starts an edit, Delete clears, Escape cancels. Mod+C copies a cell, and
// pasting fills a block of cells from tab-separated text, one request per cell. Only the rows near
// the visible part are rendered.
//
// It takes `records`, `fields` and `view` as every record view does, and follows the view's sort,
// grouping, hidden fields, field order, filter and column widths. Clicking a header (Shift+click
// adds a second sort key), dragging a column's edge (or Alt+Left/Right on a header), and "Hide
// field" in a column's menu each ask for the next view with `RequestedView`; pass it back as `view`.
//
// The shared triage keys (RecordKeys.ts) work beside the arrows: j and k move down and up (Shift
// extends the selection), x selects the focused row, Space peeks at it (Space on a checkbox cell
// still toggles it, and Shift+Space selects), and each of `shortcuts` (s for Stage) opens that
// field's picker on the focused row, on the row's cell for that field (its title cell when the field
// is hidden). A pick applies to every selected row when the focused one is selected, one request per
// row. These keys don't start an edit by typing. Peek is a card over the grid's top end that follows
// focus and the pointer while the grid keeps its keys; Space again or Escape closes it. With
// `peek: "sheet"` it's a side sheet instead: j and k step through the rows in it and Escape closes it,
// putting focus back on the row's cell.
//
// Every field kind shows and edits in its cell: choices, people, ratings (a menu of star counts)
// and relations (a searchable menu of record titles, several at once) in a menu; text, numbers,
// dates, links, emails, phones and file URLs in an input; a checkbox toggles. Rollups and formulas
// are read-only and show #ERROR when the field or the cell failed. Numbers sit right-aligned in the
// field's format.
//
// An editor saves on Enter or Tab, a date field included, and Escape puts back what the cell showed.
// With `droppedNotice` the words Escape dropped are kept instead: a toast says so, and Mod+Z on that
// cell, before anything else is edited or focus moves, opens its editor with them again.
//
// New row holds the keys typed on it until its row arrives (`focusRecord`): its first cell opens its
// editor with them, or saves them as the name when Enter was pressed among them.
//
// The row number and the title stay put while the rest scrolls sideways. Cells say who filled them
// (an agent's ✦, a dot for anything else not typed here), shimmer while an agent fills them, show
// a dot when their inputs changed, and can carry a button ("Run agent", "Retry"). An edit is a
// request, as in List: the cell shows the new value at once, and a refusal puts the old one back,
// marks the cell, and posts a Toast through the nearest ToastProvider. Each request carries `before`,
// what the cell showed when the change began, so a backend can refuse a write that no longer matches.
//
// What stands apart from the component's own update and view is under grid/, for an app to change
// without forking this file: its messages and key rules, what it shows and where (Layout.ts), the
// column helpers, and the views that take a few inputs, each beside the styles only it uses.

export const DataGridProps = /* @__PURE__ */ Schema.Struct({
	/** the table's accessible name: "Tasks" */
	label: Schema.String,
	/** this table's id for agents, unique on the page; `table:<label>` by default */
	agentId: Schema.optional(Schema.String),
	/** the records to show, in the order the app gives them */
	records: Schema.Array(Item),
	/** every field, in its own order; the view hides and orders them */
	fields: Schema.Array(Property),
	/** how the records show: sort, groupBy, hidden, order, widths and filter */
	view: Schema.optional(ViewInput),
	/** the first, frozen column: the record's title. `editable` makes it a text cell */
	title: Schema.optional(
		Schema.Struct({
			label: Schema.String,
			width: Schema.optional(Schema.Number),
			editable: Schema.optional(Schema.Boolean),
		}),
	),
	/** single keys that open a field's picker on the focused or selected rows: `{ key: "s", field: "stage" }` */
	shortcuts: Schema.optional(Schema.Array(FieldShortcut)),
	/** a checkbox per row and the action bar; true by default */
	selectable: Schema.optional(Schema.Boolean),
	/** actions offered on each record, such as archive or delete */
	actions: Schema.optional(Schema.Array(ItemAction)),
	/**
	 * an "add row" button with this label, emitting `RequestedCreate`; absent hides it (a synced table).
	 * Keys typed on it before the row arrives are held for the row
	 */
	create: Schema.optional(Schema.String),
	/**
	 * a record the app just added: its first cell takes focus as its row appears, ready to edit, its
	 * editor open with the keys typed on New row meanwhile
	 */
	focusRecord: Schema.optional(Schema.String),
	/** each row gets an open button, and Enter on a read-only title opens it */
	openable: Schema.optional(Schema.Boolean),
	/**
	 * how Space shows a row: "card", a quick look over the grid's top end that follows focus and the
	 * pointer and leaves the grid its keys (the default), or "sheet", a side sheet with the whole record
	 */
	peek: Schema.optional(Schema.Literals(["card", "sheet"])),
	/** column edges can be dragged, or moved with Alt+Arrow keys on a header; each asks for a new view */
	resizable: Schema.optional(Schema.Boolean),
	/** a "+" header after the last column, emitting `RequestedAddColumn`: its label, "Add a field" */
	addColumn: Schema.optional(Schema.String),
	/** a menu on each header ("Edit field", "Delete field"), emitting `RequestedColumnAction` */
	columnActions: Schema.optional(Schema.Array(ItemAction)),
	/** a "Hide field" entry in each field's column menu, asking for a view with the field hidden */
	hideable: Schema.optional(Schema.Boolean),
	/** a "Freeze up to here" entry in each field's column menu, asking for a view with `frozen` set */
	freezable: Schema.optional(Schema.Boolean),
	/** field headers can be dragged to a new place, or moved with Alt+Shift+Arrow keys; each asks for a new view */
	movable: Schema.optional(Schema.Boolean),
	/** why nothing here can be edited: "You can view this table, not edit it" */
	readOnly: Schema.optional(Schema.String),
	/**
	 * said as a toast when Escape drops words typed in a cell: "Dropped what you typed. Mod+Z brings it
	 * back." Mod+Z on that cell, before anything else is edited or focus moves, opens its editor with
	 * them again. Left out, Escape drops them silently, as a spreadsheet does
	 */
	droppedNotice: Schema.optional(Schema.String),
	/** show placeholder rows while the records load */
	loading: Schema.optional(Schema.Boolean),
	/** what the grid says when there are no records: a title and a hint */
	empty: Schema.optional(Schema.Struct({ title: Schema.String, hint: Schema.optional(Schema.String) })),
	/** how each requested change settled: pending, accepted, or refused with a reason */
	outcomes: Schema.optional(Schema.Array(Outcome)),
	/** a sentence about the last bulk action or a table-level refusal */
	notice: Schema.optional(Schema.NullOr(Schema.String)),
	/** how tall rows are: `compact` (32px, the default) or `comfortable` (40px) */
	density: Schema.optional(Schema.Literals(["compact", "comfortable"])),
	/** a row's height in pixels, for a height neither density gives; wins over `density` */
	rowHeight: Schema.optional(Schema.Number),
	/**
	 * a row under the records where each column adds up: a count, a sum, the earliest date. The
	 * person picks one per column; the pick comes back as `RequestedView`, in the view's `calculations`
	 */
	calculate: Schema.optional(Schema.Boolean),
	/** the locale numbers and dates are formatted in; the browser's by default */
	locale: Schema.optional(Schema.String),
})
export type DataGridProps = typeof DataGridProps.Type

const Focus = /* @__PURE__ */ Schema.Struct({ item: Schema.String, key: Schema.String })

/**
 * A cell with its editor open, and what the cell showed as it opened (`seen`): the change it ends in
 * is a change from that, whatever the records hold since. `byKey` when a key opened it, so its menu
 * lights its first choice. A shortcut's picker is anchored on a cell rather than editing it, and has
 * neither.
 */
const Opened = /* @__PURE__ */ Schema.Struct({
	item: Schema.String,
	key: Schema.String,
	seen: Schema.optional(Value),
	byKey: Schema.optional(Schema.Boolean),
})

/** One cell's change, kept so Mod+Z can put it back. */
const Change = /* @__PURE__ */ Schema.Struct({ item: Schema.String, key: Schema.String, before: Value, after: Value })
type Change = typeof Change.Type
const HISTORY = 50

/** Words Escape dropped from a cell's editor, which Mod+Z on that cell brings back (`droppedNotice`). */
const Dropped = /* @__PURE__ */ Schema.Struct({ item: Schema.String, key: Schema.String, text: Schema.String })

/** Keys typed on New row while the row it asked for is not here yet; `entered` once Enter was pressed among them. */
const Held = /* @__PURE__ */ Schema.Struct({ text: Schema.String, entered: Schema.Boolean })

export const DataGridModel = /* @__PURE__ */ Schema.Struct({
	nonce: Schema.String,
	seq: Schema.Number,
	focus: Schema.NullOr(Focus),
	selected: Schema.Array(Schema.String),
	anchor: Schema.NullOr(Schema.String),
	/** the cell being edited, or the cell a shortcut's picker is anchored on */
	editing: Schema.NullOr(Opened),
	/** a shortcut's picker: the field it changes and the rows it changes */
	shortcut: Schema.NullOr(Schema.Struct({ field: Schema.String, targets: Schema.Array(Schema.String) })),
	draft: Schema.String,
	query: Schema.String,
	pending: Schema.Array(Edit),
	dismissed: Schema.Array(Schema.String),
	/** the refusals already posted as toasts */
	toasted: Schema.Array(Schema.String),
	scroll: Schema.NullOr(VirtualListScrollTo),
	/** a column edge being dragged: where it started, and its width now */
	resizing: Schema.NullOr(
		Schema.Struct({ key: Schema.String, x: Schema.Number, base: Schema.Number, width: Schema.Number }),
	),
	/** the press began on the cell that already had focus, so its click edits */
	armed: Schema.Boolean,
	/** the column whose menu is open */
	columnMenu: Schema.NullOr(Schema.String),
	/** the column whose calculation menu is open */
	calcMenu: Schema.optional(Schema.NullOr(Schema.String)),
	/** the groups folded away, by value */
	collapsed: Schema.Array(Schema.String),
	/** the row shown in Peek */
	peek: Schema.NullOr(Schema.String),
	/** the corner a cell range started from; the range runs from it to the focused cell */
	range: Schema.NullOr(Focus),
	/** a pointer is down on a cell, so moving over others stretches the range */
	selecting: Schema.Boolean,
	/** the rows the open editor writes to besides its own: the range's, or the selected rows */
	targets: Schema.Array(Schema.String),
	/** the edits this grid asked for, newest last, each a batch Mod+Z puts back at once */
	history: Schema.Array(Schema.Array(Change)),
	/** the batches Mod+Z put back, for Mod+Shift+Z */
	future: Schema.Array(Schema.Array(Change)),
	/** the column being dragged to a new place */
	dragging: Schema.NullOr(Schema.String),
	/** what the last paste or fill couldn't do, said under the toolbar until the next change */
	said: Schema.String,
	/** the device's pointer is coarse (a finger), so rows default to a taller height */
	coarse: Schema.Boolean,
	/** words Escape dropped, while Mod+Z on their cell can bring them back (`droppedNotice`) */
	dropped: Schema.NullOr(Dropped).pipe(Schema.withDecodingDefaultKey(Effect.succeed(null))),
	/** keys typed on New row while the row it asked for is not here yet */
	held: Schema.NullOr(Held).pipe(Schema.withDecodingDefaultKey(Effect.succeed(null))),
})
export type DataGridModel = typeof DataGridModel.Type

// The grid's messages are in grid/Message.ts, beside the key rules and the views that send them, and
// are exported here again from where apps, templates and tests import them.
export { DataGridMessage } from "./grid/Message.ts"

export const DataGridEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	...RecordViewEvents,
	/** a cell's button: "Run agent", "Retry", a button field's press */
	RequestedCellAction: { item: Schema.String, key: Schema.String, action: Schema.String },
	/** the "+" header was pressed: open a field editor to add a field */
	RequestedAddColumn: {},
	/** one of `columnActions` on a column (title for the first) */
	RequestedColumnAction: { key: Schema.String, action: Schema.String },
})
export type DataGridEvents = typeof DataGridEvents.Type

/** what a dragged column header carries */
const COLUMN_DRAG = "application/x-uicontext-column"
const MIN_WIDTH = 72
const ADD_WIDTH = 44
const GROUP_HEIGHT = 36
const MAX_WIDTH = 800

// --- layout ----------------------------------------------------------------------------------------

const propertyOf = (props: DataGridProps, key: string): Property | undefined =>
	key === TITLE ? titlePropertyOf(props) : props.fields.find((p) => p.key === key)

/** Why a cell can't be edited, or undefined when it can. */
const lockedReason = (props: DataGridProps, item: Item, key: string): string | undefined => {
	if (props.readOnly !== undefined) return props.readOnly
	if (key === TITLE) return props.title?.editable === true ? item.locked : "The title is edited on the record's page."
	const property = propertyOf(props, key)
	if (property === undefined) return `There's no field ${key}.`
	return item.locked ?? fieldLocked(property) ?? item.cells?.[key]?.locked
}

const shownValue = (model: DataGridModel, props: DataGridProps, item: Item, key: string): Value => {
	const shown = shownEdit(model.pending, props.outcomes, item, key)
	return shown._tag === "Pending" ? shown.value : readValue(item, key)
}

const visibleSelection = (model: DataGridModel, layout: Layout) => model.selected.filter((id) => layout.index.has(id))

const widthOf = (model: DataGridModel, column: Column) =>
	model.resizing?.key === column.key ? model.resizing.width : column.width

/** The shortcuts that open something here: a field that is editable and not computed. */
const liveShortcuts = (props: DataGridProps) =>
	props.readOnly !== undefined
		? []
		: usableShortcuts(props.shortcuts, props.fields).filter((s) => {
				const field = props.fields.find((f) => f.key === s.field)
				return field !== undefined && fieldLocked(field) === undefined
			})

/** A cell range: its rows in body order and its columns, or null when focus isn't on a body cell. */
interface Range {
	readonly rows: ReadonlyArray<Item>
	readonly keys: ReadonlyArray<string>
	/** one cell: no range to speak of */
	readonly single: boolean
}

const rangeOf = (model: DataGridModel, layout: Layout): Range | null => {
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

/** Whether the device's pointer is a finger, measured once on the client. */
/**
 * Reports the record `focusRecord` names once its first cell is in the document, so it takes focus as
 * its row appears
 */
export const RowMounted = /* @__PURE__ */ Mount.make("DataGrid.RowMounted", { args: { item: Schema.String } }, (_node, { item }) =>
	Effect.succeed(item),
)

const MeasurePointer = /* @__PURE__ */ Mount.make("DataGrid.MeasurePointer", {}, (node: HTMLElement) =>
	Effect.sync(() => node.ownerDocument.defaultView?.matchMedia("(pointer: coarse)").matches === true),
)

/** The footer's word on a range: its size, and the sum and average of its numbers. */
const rangeSummary = (range: Range, props: DataGridProps, model: DataGridModel): string => {
	const format = new Intl.NumberFormat(props.locale, { maximumFractionDigits: 2 })
	const numbers = range.rows.flatMap((row) =>
		range.keys.flatMap((key) => {
			const property = propertyOf(props, key)
			const value = shownValue(model, props, row, key)
			return property !== undefined && numeric(property) && typeof value === "number" ? [value] : []
		}),
	)
	const size = `${format.format(range.rows.length * range.keys.length)} cells`
	if (numbers.length === 0) return `· ${size}`
	const sum = numbers.reduce((a, b) => a + b, 0)
	return `· ${size} · Sum ${format.format(sum)} · Average ${format.format(sum / numbers.length)}`
}

// --- commands and mounts ----------------------------------------------------------------------------

const Cell = /* @__PURE__ */ Html.ref("DataGrid.cell", "td")
const Header = /* @__PURE__ */ Html.ref("DataGrid.header", "th")
const cellRef = (item: string, key: string) => Cell.at(`${item}\u0001${key}`)

const focusCell = (item: string, key: string, retry = 0) =>
	isGroupKey(item)
		? HtmlCommand.focus(cellRef(item, ""), ({ found }) => DataGridMessage.CompletedFocus({ found, item, key, retry }))
		: item === HEADER
			? HtmlCommand.focus(Header.at(key), () => Component.noop)
			: HtmlCommand.focus(cellRef(item, key), ({ found }) => DataGridMessage.CompletedFocus({ found, item, key, retry }))

const silent = () => Component.noop

const CopyText = /* @__PURE__ */ Command.make("DataGrid.CopyText", { args: { text: Schema.String } }, ({ text }) =>
	writeClipboard(text).pipe(
		Effect.ignore,
		Effect.as(Component.noop),
	),
)

/**
 * A browser drops an element's scroll offset when the element leaves the document, so a grid whose
 * element moves to a new parent (a panel docking beside it) would come back scrolled to the top
 * while its rows are still drawn where the user had scrolled: an empty grid. The viewport runs a
 * no-op animation, which starts again each time the element is inserted, and this puts the offset
 * back, which also tells the list to draw the rows there.
 */
const KeepScrollOnMove = /* @__PURE__ */ Mount.makeStream("DataGrid.KeepScrollOnMove", {}, (viewport: HTMLElement) =>
	Stream.callback<never>(() =>
		Effect.acquireRelease(
			Effect.sync(() => {
				let top = viewport.scrollTop
				let left = viewport.scrollLeft
				const listeners = new AbortController()
				viewport.addEventListener(
					"scroll",
					() => {
						top = viewport.scrollTop
						left = viewport.scrollLeft
					},
					{ signal: listeners.signal, passive: true },
				)
				viewport.addEventListener(
					"animationstart",
					(event) => {
						// the edge fade's scroll-driven animation starts too; only the insertion one counts
						if (event.target !== viewport || event.animationName !== inserted) return
						if (viewport.scrollTop === top && viewport.scrollLeft === left) return
						viewport.scrollTo({ top, left, behavior: "instant" })
					},
					{ signal: listeners.signal },
				)
				return () => listeners.abort()
			}),
			(cleanup) => Effect.sync(cleanup),
		),
	),
)

// --- the agent contract ----------------------------------------------------------------------------

const SNAPSHOT_ROWS = 12

const DataGridAgent = Agent.contract({
	component: "DataGrid",
	message: DataGridMessage,
	id: (props: DataGridProps) => props.agentId ?? `table:${props.label}`,
	label: (_model: DataGridModel, props) => props.label,
	snapshot: {
		schema: Schema.Struct({
			/** the rows the view shows, after its filter */
			records: Schema.Number,
			columns: Schema.Array(
				Schema.Struct({
					key: Schema.String,
					label: Schema.String,
					kind: Schema.String,
					readOnly: Schema.NullOr(Schema.String),
				}),
			),
			sort: Schema.Array(Sort),
			groupBy: Schema.NullOr(Schema.String),
			hidden: Schema.Array(Schema.String),
			shown: Schema.Array(
				Schema.Struct({ id: Schema.String, title: Schema.String, values: Schema.Record(Schema.String, Schema.String) }),
			),
			more: Schema.Number,
			selected: Schema.Array(Schema.String),
			peek: Schema.NullOr(Schema.String),
			generating: Schema.Number,
			refused: Schema.Array(Schema.Struct({ item: Schema.String, key: Schema.String, message: Schema.String })),
			notice: Schema.NullOr(Schema.String),
			readOnly: Schema.NullOr(Schema.String),
		}),
		from: (model, props) => {
			const layout = layoutOf(props, model.collapsed)
			const columns = layout.columns.slice(1)
			return {
				records: layout.order.length,
				columns: columns.map((c) => ({
					key: c.key,
					label: c.property.label,
					kind: c.property.kind,
					readOnly: fieldLocked(c.property) ?? null,
				})),
				sort: layout.view.sort,
				groupBy: layout.view.groupBy,
				hidden: layout.view.hidden,
				shown: layout.order.slice(0, SNAPSHOT_ROWS).map((item) => ({
					id: item.id,
					title: recordName(item),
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
				peek: model.peek,
				generating: props.records.reduce(
					(n, i) => n + Object.values(i.cells ?? {}).filter((c) => c.status === "generating").length,
					0,
				),
				refused: refusals(model.pending, props.records, props.outcomes).map(({ item, key, message }) => ({
					item,
					key,
					message,
				})),
				notice: props.notice ?? null,
				readOnly: props.readOnly ?? null,
			}
		},
	},
	choices: (_model, props) => props.records.map((i) => ({ value: i.id, label: recordName(i) })),
	actions: {
		CommittedEdit: {
			description:
				"Set one cell. key: a column key (or title when it's editable). value: an option value, a list of them, text, a number, an ISO date, true/false, or null to clear",
			enabled: (_model, props) => props.readOnly === undefined,
			check: (_model, props, message: { readonly item: string; readonly key: string; readonly value: Value }) => {
				const item = props.records.find((i) => i.id === message.item)
				if (item === undefined) return `There's no row ${message.item}.`
				const locked = lockedReason(props, item, message.key)
				if (locked !== undefined) return locked
				return invalidValue(propertyOf(props, message.key)!, message.value)
			},
			settled: (model, props, message: { readonly item: string; readonly key: string }) =>
				shownEdit(
					model.pending,
					props.outcomes,
					props.records.find((i) => i.id === message.item),
					message.key,
				)._tag !== "Pending",
		},
		ClickedCellAction: {
			description: "Press a cell's button, such as Run agent or Retry (see the cell's action in the page)",
			check: (_model, props, message: { readonly item: string; readonly key: string; readonly action: string }) =>
				props.records.find((i) => i.id === message.item)?.cells?.[message.key]?.action?.id === message.action
					? undefined
					: `That cell has no ${message.action} button.`,
		},
		RequestedSelection: {
			description: "Select rows by id, replacing the selection ([] clears it)",
			enabled: (_model, props) => props.selectable !== false,
			check: (_model, props, message: { readonly items: ReadonlyArray<string> }) => {
				const missing = message.items.filter((id) => !props.records.some((i) => i.id === id))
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
			description: "Order the rows by a column key (or title), asc or desc, replacing the view's sort; direction null drops it",
			check: (_model, props, message: { readonly key: string }) =>
				propertyOf(props, message.key) === undefined ? `There's no column ${message.key}.` : undefined,
		},
		ActivatedRow: {
			description: "Open a row",
			enabled: (_model, props) => props.openable === true,
			check: (_model, props, message: { readonly item: string }) =>
				props.records.some((i) => i.id === message.item) ? undefined : `There's no row ${message.item}.`,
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
					: (props.columnActions ?? []).some((a) => a.id === message.action && offersOn(a, message.key))
						? undefined
						: `${message.action} isn't one of the columns' actions.`,
			consequential: (_model, props, message: { readonly action: string }) =>
				(props.columnActions ?? []).some((a) => a.id === message.action && a.consequential === true),
			confirmationTitle: (_model, props, message: { readonly action: string }) =>
				props.columnActions?.find((action) => action.id === message.action)?.label,
			targetOf: (_model, _props, message: { readonly key: string }) => ({ column: message.key }),
		},
		ClickedHideColumn: {
			description: "Hide a field's column from this view (key: a field key)",
			enabled: (_model, props) => props.hideable === true,
			check: (_model, props, message: { readonly key: string }) =>
				props.fields.some((f) => f.key === message.key) ? undefined : `There's no field ${message.key}.`,
		},
		ClickedPeek: {
			description: "Show a row's fields in Peek, beside the grid",
			check: (_model, props, message: { readonly item: string }) =>
				props.records.some((i) => i.id === message.item) ? undefined : `There's no row ${message.item}.`,
		},
		ClosedPeek: {
			description: "Close Peek",
			enabled: (model) => model.peek !== null,
		},
	},
})

// --- the component ---------------------------------------------------------------------------------------

export const DataGrid = /* @__PURE__ */ Html.component({
	name: "DataGrid",
	props: DataGridProps,
	model: DataGridModel,
	message: DataGridMessage,
	events: DataGridEvents,
	reads: { locale: localeSource, toast: { provider: ToastProvider, optional: true }, direction },
	slots: ["empty"],
	restore: (model) => ({
		...model,
		nonce: makeRequestNonce(),
		editing: null,
		shortcut: null,
		draft: "",
		query: "",
		scroll: null,
		resizing: null,
		armed: false,
		peek: null,
		selecting: false,
		targets: [],
		dragging: null,
		calcMenu: null,
		dropped: null,
		held: null,
	}),
}).make({
	init: () => ({
		nonce: makeRequestNonce(),
		seq: 0,
		focus: null,
		selected: [],
		anchor: null,
		editing: null,
		shortcut: null,
		draft: "",
		query: "",
		pending: [],
		dismissed: [],
		toasted: [],
		scroll: null,
		resizing: null,
		armed: false,
		columnMenu: null,
		calcMenu: null,
		collapsed: [],
		peek: null,
		range: null,
		selecting: false,
		targets: [],
		history: [],
		future: [],
		dragging: null,
		said: "",
		coarse: false,
		dropped: null,
		held: null,
	}),
	onPropsChange: (props, previous) => (sameSort(props.view, previous.view) ? undefined : DataGridMessage.ChangedSort()),
	subscriptions: ($) => [
		DataGridAgent($),
		RefusalToasts(untoasted($.model.pending, $.props.records, $.props.outcomes, $.model.toasted), (requests) =>
			DataGridMessage.RefusedEdits({ requests }),
		),
	],
	update: ($, message) => {
		const props = $.props
		const model = $.model
		const layout = layoutOf(withLocale($, props), model.collapsed)
		const pending = prunePending(model.pending, props.records, props.outcomes, model.dismissed)
		const editable = (itemId: string, key: string) => {
			const item = layout.byId.get(itemId)
			return item !== undefined && propertyOf(props, key) !== undefined && lockedReason(props, item, key) === undefined
		}
		/** asks for the view with `change` applied */
		const requestView = (change: Partial<View>) =>
			$.emit(DataGridEvents.RequestedView({ view: { ...layout.view, ...change } }))

		/**
		 * the new values of several cells, one request each; cells that refuse or don't change are
		 * skipped. The batch goes on the undo stack (or, for an undo, on the redo stack).
		 */
		const commitMany = (
			edits: ReadonlyArray<{ readonly item: string; readonly key: string; readonly value: Value }>,
			close: boolean,
			mode: "edit" | "undo" | "redo" = "edit",
		) => {
			let seq = model.seq
			const next: Array<Edit> = []
			const changes: Array<Change> = []
			for (const e of edits) {
				const item = layout.byId.get(e.item)
				const property = propertyOf(props, e.key)
				if (item === undefined || property === undefined || !editable(e.item, e.key)) continue
				if (invalidValue(property, e.value) !== undefined) continue
				const before = shownValue(model, props, item, e.key)
				if (sameValue(before, e.value)) continue
				// from what the person saw as the editor opened, when this is that cell (null when it showed
				// nothing); else from what the cell shows now
				const opened = model.editing
				const seen =
					opened !== null && opened.item === e.item && opened.key === e.key && opened.seen !== undefined ? opened.seen : before
				next.push({ request: `${model.nonce}.${seq}`, item: e.item, key: e.key, value: e.value, before: seen })
				changes.push({ item: e.item, key: e.key, before, after: e.value })
				seq++
			}
			const closed = close ? { editing: null, shortcut: null, draft: "", query: "", targets: [] } : {}
			const push = (stack: ReadonlyArray<ReadonlyArray<Change>>) =>
				changes.length === 0 ? stack : [...stack, changes].slice(-HISTORY)
			const stacks =
				mode === "edit"
					? { history: push(model.history), future: changes.length === 0 ? model.future : [] }
					: mode === "undo"
						? { history: model.history.slice(0, -1), future: push(model.future) }
						: { history: push(model.history), future: model.future.slice(0, -1) }
			let step = $.evolve({ ...closed, ...stacks, seq, pending: [...pending, ...next], said: next.length > 0 ? "" : model.said })
			for (const e of next) step = step.emit(DataGridEvents.RequestedEdit(e))
			return step
		}

		/**
		 * like commitMany, for a paste or a fill: the cells whose field can't take their value keep
		 * theirs, and a sentence (and a toast) says which and why
		 */
		const commitReporting = (
			edits: ReadonlyArray<{ readonly item: string; readonly key: string; readonly value: Value }>,
			verb: string,
		) => {
			const bad = edits.flatMap((e) => {
				const property = propertyOf(props, e.key)
				return property !== undefined && editable(e.item, e.key) && invalidValue(property, e.value) !== undefined
					? [{ ...e, property }]
					: []
			})
			const step = commitMany(edits, false)
			const first = bad[0]
			if (first === undefined) return step
			const fields = [...new Set(bad.map((b) => b.property.label))]
			const why = fields.map((label) => takesText(bad.find((b) => b.property.label === label)!.property)).join(" ")
			const row = layout.byId.get(first.item)
			const said =
				bad.length === 1
					? `${why} ${row?.prefix ?? recordName(row)} kept its ${first.property.label.toLowerCase()}.`
					: `${why} ${bad.length} of ${edits.length} cells kept their values.`
			return step
				.evolve({ said })
				.send(ToastProvider, showToast({ id: `${verb}:${model.nonce}.${model.seq}`, title: t($, "table.couldnTVerbEvery", { verb }), description: said, variant: "danger" }))
		}

		/** puts the newest batch back (undo), or applies the newest undone one again (redo) */
		const replay = (mode: "undo" | "redo") => {
			const batch = (mode === "undo" ? model.history : model.future).at(-1)
			if (batch === undefined || props.readOnly !== undefined) return $.model
			// a batch on either stack is what it changed, so both put `before` back; a cell someone
			// changed since is left alone
			const edits = batch.flatMap((c) => {
				const item = layout.byId.get(c.item)
				return item !== undefined && sameValue(shownValue(model, props, item, c.key), c.after)
					? [{ item: c.item, key: c.key, value: c.before }]
					: []
			})
			const step = commitMany(edits, true, mode).evolve({ editing: null, draft: "", targets: [] })
			const first = edits[0]
			const row = first === undefined ? undefined : layout.at.get(first.item)
			return first === undefined || row === undefined || !layout.cells.includes(first.key)
				? step
				: step
						.evolve({
							focus: { item: first.item, key: first.key },
							range: null,
							scroll: { target: { _tag: "Key", key: rowKey(first.item) }, align: "nearest", id: model.seq },
						})
						.run(focusCell(first.item, first.key))
		}

		/** the other rows an edit of this cell also writes: the range's in its column, or the selected rows */
		const bulkTargets = (itemId: string, key: string): ReadonlyArray<string> => {
			if (key === TITLE) return []
			const range = rangeOf(model, layout)
			const rows =
				range !== null && !range.single && range.keys.includes(key) && range.rows.some((r) => r.id === itemId)
					? range.rows.map((r) => r.id)
					: shortcutTargets(itemId, visibleSelection(model, layout))
			return rows.filter((id) => id !== itemId && editable(id, key))
		}

		const commit = (itemId: string, key: string, value: Value, refocus: boolean) => {
			const rows = model.editing?.item === itemId && model.editing.key === key ? model.targets : []
			const step = commitMany(
				[itemId, ...rows].map((id) => ({ item: id, key, value })),
				true,
			)
			return refocus ? step.run(focusCell(itemId, key)) : step
		}

		/**
		 * starts editing a cell: the menu for choices, an input for the rest, a toggle for a checkbox.
		 * `typed` starts with it, the input's text or the menu's query; `byKey` when a key opened it
		 */
		const edit = (itemId: string, key: string, typed?: string, byKey = false) => {
			const item = layout.byId.get(itemId)
			const property = propertyOf(props, key)
			if (item === undefined || property === undefined || !editable(itemId, key)) {
				return $.evolve({ focus: { item: itemId, key } })
			}
			const editor = key === TITLE ? "input" : editorOf(property)
			const shown = shownValue(model, props, item, key)
			// the cell remembers what it showed as its editor opened: its change is a change from that,
			// whatever the records have become since
			const opened = { item: itemId, key, seen: shown, byKey }
			const targets = bulkTargets(itemId, key)
			const everyRow = (value: Value) =>
				commitMany(
					[itemId, ...targets].map((id) => ({ item: id, key, value })),
					false,
				)
			if (editor === "toggle") {
				return typed === undefined ? everyRow(shown !== true) : $.model
			}
			if (editor === "menu") {
				// a digit on a rating sets it, as a spreadsheet's star column does
				if (property.kind === "rating" && typed !== undefined && /^\d$/u.test(typed)) {
					const stars = Number(typed)
					return invalidValue(property, stars) === undefined ? everyRow(stars) : $.model
				}
				return $.evolve({
					focus: { item: itemId, key },
					editing: opened,
					shortcut: null,
					targets,
					query: typed ?? "",
				})
			}
			if (editor === "none") return $.evolve({ focus: { item: itemId, key } })
			return $.evolve({
				focus: { item: itemId, key },
				editing: opened,
				shortcut: null,
				targets,
				draft: typed ?? inputText(shown),
			}).run(HtmlCommand.focus(Editor, silent))
		}

		/** a shortcut's key on a row: the field's picker on the focused row, for every target row */
		const openShortcut = (field: string, itemId: string, back: NonNullable<DataGridModel["focus"]>) => {
			const property = props.fields.find((f) => f.key === field)
			const item = layout.byId.get(itemId)
			if (property === undefined || item === undefined) return $.model
			const targets = shortcutTargets(itemId, visibleSelection(model, layout)).filter((id) => editable(id, field))
			if (targets.length === 0) return $.model
			const editor = editorOf(property)
			if (editor === "toggle") {
				const next = shownValue(model, props, item, field) !== true
				return commitMany(
					targets.map((id) => ({ item: id, key: field, value: next })),
					false,
				)
			}
			const anchor = layout.cells.includes(field) ? field : TITLE
			if (editor === "menu") {
				return $.evolve({ focus: back, editing: { item: itemId, key: anchor }, shortcut: { field, targets }, targets: [], query: "" })
			}
			// a text-like field edits in its cell, when the view shows it
			return editor === "input" && anchor === field ? edit(itemId, field, undefined, true) : $.model
		}

		const changeSelection = (selected: ReadonlyArray<string>, anchor: string | null) => {
			const next = [...new Set(selected)]
			const step = $.evolve({ selected: next, anchor, pending })
			return sameValue(next, model.selected) ? step : step.emit(DataGridEvents.Selected({ items: next }))
		}

		const toggleOne = (itemId: string, shift: boolean) => {
			if (props.selectable === false || !layout.index.has(itemId)) return $.model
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

		const card = props.peek !== "sheet"

		/** moves focus to an entry (a row or a group's header; the column header at -1) and a cell */
		const moveTo = (row: number, key: string) => {
			if (row < 0) return $.evolve({ focus: { item: HEADER, key }, range: null }).run(focusCell(HEADER, key))
			const entry = layout.entries[Math.min(layout.entries.length - 1, row)]
			if (entry === undefined) return $.evolve({})
			const id = entry._tag === "Group" ? groupKey(entry.group.value) : entry.item.id
			return $.evolve({
				focus: { item: id, key },
				range: null,
				// the peek card follows focus while it's open
				...(card && model.peek !== null && entry._tag !== "Group" ? { peek: id } : {}),
				scroll: { target: { _tag: "Key", key: layout.keys[layout.at.get(id) ?? 0]! }, align: "nearest", id: model.seq },
				seq: model.seq + 1,
			}).run(focusCell(id, key))
		}

		/** stretches the cell range from its corner to a body row and column, as Shift+Arrow does */
		const extendTo = (row: number, key: string, anchor: NonNullable<DataGridModel["focus"]>) => {
			const target = layout.visible[Math.max(0, Math.min(layout.visible.length - 1, row))]
			if (target === undefined) return $.model
			return $.evolve({
				focus: { item: target.id, key },
				range: model.range ?? anchor,
				scroll: { target: { _tag: "Key", key: rowKey(target.id) }, align: "nearest", id: model.seq },
				seq: model.seq + 1,
			}).run(focusCell(target.id, key))
		}

		/** the range as tab-separated text, a row per line */
		const rangeText = (range: Range) =>
			range.rows
				.map((row) =>
					range.keys
						.map((key) => {
							const property = propertyOf(props, key)
							return property === undefined ? "" : copiedText(property, shownValue(model, props, row, key), localeOf($, props.locale))
						})
						.join("\t"),
				)
				.join("\n")

		/** empties every cell of the range a person can edit */
		const clearRange = (range: Range) =>
			commitMany(
				range.rows.flatMap((row) =>
					range.keys.flatMap((key) => {
						const property = propertyOf(props, key)
						return property === undefined || key === TITLE
							? []
							: [{ item: row.id, key, value: property.kind === "attachment" ? [] : null }]
					}),
				),
				false,
			)

		/** the field order with one column moved before or after another, or null when it can't move there */
		const columnOrder = (key: string, on: string, after: boolean): ReadonlyArray<string> | null => {
			if (props.movable !== true || key === on || key === TITLE || on === TITLE) return null
			const order = visibleFields(props.fields, { ...layout.view, hidden: [] })
				.map((f) => f.key)
				.filter((k) => k !== key)
			const at = order.indexOf(on)
			if (at < 0 || !props.fields.some((f) => f.key === key)) return null
			order.splice(after ? at + 1 : at, 0, key)
			return order
		}

		const toggleGroup = (group: string, open?: boolean) => {
			const closed = model.collapsed.includes(group)
			if (open !== undefined && open === !closed) return $.model
			return $.evolve({ collapsed: closed ? model.collapsed.filter((g) => g !== group) : [...model.collapsed, group] })
		}

		const resizeBy = (key: string, delta: number) => {
			const column = layout.columns.find((c) => c.key === key)
			if (column === undefined || props.resizable !== true) return $.model
			const width = Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, widthOf(model, column) + delta))
			return requestView({ widths: { ...layout.view.widths, [key]: width } })
		}

		const runCellAction = (itemId: string, key: string, action: string) =>
			layout.byId.get(itemId)?.cells?.[key]?.action?.id === action
				? $.emit(DataGridEvents.RequestedCellAction({ item: itemId, key, action }))
				: $.model

		/** closes whatever menu editor is open and puts focus back where it was */
		const closeMenu = () => {
			if (model.editing === null) return $.model
			const back = model.focus ?? model.editing
			return $.evolve({ editing: null, shortcut: null, query: "", targets: [] }).run(focusCell(back.item, back.key))
		}

		const answer = DataGridMessage.match(message, {
			// focus arriving between a press and its click means the cell didn't have it: that click
			// focuses, not edits, even on the cell the grid last had focus on (as after an edit saved by
			// clicking away, when the next single-key shortcut must reach the grid, not a reopened editor)
			FocusedCell: ({ item, key }) =>
				model.focus?.item === item && model.focus.key === key && !model.armed
					? $.model
					: $.evolve({ focus: { item, key }, armed: false }),
			PressedCell: ({ item, key, shift }) =>
				shift === true && model.focus !== null && layout.row.has(model.focus.item) && layout.row.has(item)
					? // Shift+click stretches a range from the focused cell
						$.evolve({ armed: false, range: model.range ?? model.focus, selecting: false })
					: $.evolve({
							armed: model.focus?.item === item && model.focus.key === key && model.editing === null,
							range: layout.row.has(item) ? { item, key } : null,
							selecting: layout.row.has(item),
						}),
			// a click on the focused cell opens its picker or flips its checkbox, as a database does; a
			// text, number or date cell edits on a double-click, Enter or typing, as a spreadsheet does
			ClickedCell: ({ item, key, shift }) => {
				const property = propertyOf(props, key)
				const opensOnClick = property !== undefined && key !== TITLE && editorOf(property) !== "input"
				return shift !== true && model.armed && opensOnClick ? edit(item, key) : $.evolve({ focus: { item, key } })
			},
			ClickedRowNumber: ({ item }) =>
				layout.row.has(item)
					? $.evolve({ focus: { item, key: TITLE }, range: null }).run(focusCell(item, TITLE))
					: $.model,
			CompletedMeasurePointer: ({ coarse }) => (coarse === model.coarse ? $.model : $.evolve({ coarse })),
			ClickedDismissNotice: () => $.evolve({ said: "" }),
			PressedEditorUndo: () => {
				if (model.editing === null) return $.model
				const { item, key } = model.editing
				const closed = $.evolve({ editing: null, draft: "", query: "", targets: [] })
				return model.history.length === 0 ? closed.run(focusCell(item, key)) : replay("undo")
			},
			EnteredCell: ({ item, key }) =>
				!model.selecting || !layout.row.has(item) || (model.focus?.item === item && model.focus.key === key)
					? $.model
					: $.evolve({ focus: { item, key }, armed: false }),
			ReleasedPointer: () => {
				if (!model.selecting) return $.model
				const step = $.evolve({ selecting: false })
				const focus = model.focus
				// the pointer stretched a range: focus follows its far corner, so keys go on from there
				return focus !== null && model.range !== null && (model.range.item !== focus.item || model.range.key !== focus.key)
					? step.run(focusCell(focus.item, focus.key))
					: step
			},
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
				if (mod && (key === "c" || key === "x")) {
					const range = rangeOf(model, layout)
					if (range === null) return $.model
					const copy = CopyText.make({ text: rangeText(range) })
					return key === "x" && props.readOnly === undefined ? clearRange(range).run(copy) : $.run(copy)
				}
				// Mod+Z first brings back the words Escape dropped from this cell
				if (mod && key === "z" && !shift && model.dropped !== null) {
					return edit(model.dropped.item, model.dropped.key, model.dropped.text, true)
				}
				if (mod && (key === "z" || key === "y")) return replay(key === "y" || shift ? "redo" : "undo")
				if (mod && key === "d") {
					// fill down: the range's top row into the rows below it, or the row above into this cell
					const range = rangeOf(model, layout)
					if (range === null || props.readOnly !== undefined) return $.model
					const [top, ...below] = range.rows
					if (top === undefined) return $.model
					if (below.length === 0) {
						const above = layout.visible[(layout.row.get(top.id) ?? 0) - 1]
						return above === undefined
							? $.model
							: commitMany(
									range.keys.map((k) => ({ item: top.id, key: k, value: shownValue(model, props, above, k) })),
									false,
								)
					}
					return commitMany(
						below.flatMap((row) =>
							range.keys.map((k) => ({ item: row.id, key: k, value: shownValue(model, props, top, k) })),
						),
						false,
					)
				}
				if (mod && key === "Enter") {
					const action = item?.cells?.[focus.key]?.action
					return item === undefined || action === undefined ? $.model : runCellAction(item.id, focus.key, action.id)
				}
				// the shared triage keys: j/k, x, Space and the field shortcuts
				// every configured shortcut is taken, so a key that opens nothing here never starts an edit
				const intent = onHeader ? null : collectionIntent({ key, shift, alt, mod }, props.shortcuts ?? [])
				if (intent !== null) {
					switch (intent._tag) {
						case "Move": {
							const target = Math.max(0, Math.min(lastRow, row + intent.by))
							const step = moveTo(target, focus.key)
							const next = layout.entries[target]
							if (!intent.extend || item === undefined || next?._tag !== "Row" || props.selectable === false) {
								return step
							}
							const anchor = model.anchor !== null && layout.index.has(model.anchor) ? model.anchor : item.id
							const a = layout.index.get(anchor) ?? 0
							const b = layout.index.get(next.item.id) ?? 0
							const span = layout.order.slice(Math.min(a, b), Math.max(a, b) + 1).map((i) => i.id)
							const selected = [...new Set([...model.selected, ...span])]
							return step.evolve({ selected, anchor }).emit(DataGridEvents.Selected({ items: selected }))
						}
						case "Select":
							return item === undefined ? $.model : toggleOne(item.id, false)
						case "Peek": {
							if (item === undefined) return $.model
							// Space on a checkbox still toggles it
							if (propertyOf(props, focus.key)?.kind === "checkbox") return edit(item.id, focus.key)
							// Space again closes the card
							return card && model.peek === item.id ? $.evolve({ peek: null }) : $.evolve({ peek: item.id, focus })
						}
						case "Shortcut":
							return item === undefined || !liveShortcuts(props).some((s) => s.field === intent.field)
								? $.model
								: openShortcut(intent.field, item.id, focus)
					}
				}
				if (shift && !alt && !mod && item !== undefined && key.startsWith("Arrow")) {
					const at = layout.row.get(item.id) ?? 0
					const next =
						key === "ArrowDown" || key === "ArrowUp"
							? { row: at + (key === "ArrowDown" ? 1 : -1), key: focus.key }
							: { row: at, key: layout.cells[col + (inlineKey(key, $.reads.direction) === "ArrowRight" ? 1 : -1)] ?? focus.key }
					return extendTo(next.row, next.key, focus)
				}
				switch (key) {
					case "ArrowDown":
						return moveTo(Math.min(lastRow, row + 1), focus.key)
					case "ArrowUp":
						return moveTo(row - 1, focus.key)
					case "ArrowLeft":
					case "ArrowRight": {
						const delta = inlineKey(key, $.reads.direction) === "ArrowRight" ? 1 : -1
						if (onHeader && alt && shift) {
							const neighbour = layout.cells[col + delta]
							const order = neighbour === undefined ? null : columnOrder(focus.key, neighbour, delta > 0)
							return order === null ? $.model : requestView({ order })
						}
						if (onHeader && alt) return resizeBy(focus.key, delta * 16)
						// on a group's header, Left folds it and Right opens it, as a tree does
						if (onGroup !== undefined) return toggleGroup(onGroup, delta > 0)
						// so do they on the title of a row with sub-items
						const nest = focus.key === TITLE ? layout.nested?.get(focus.item) : undefined
						if (nest !== undefined && nest.children > 0 && (delta > 0) === nest.folded) return toggleGroup(`r:${focus.item}`, delta > 0)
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
						if (onHeader) {
							return key === "Enter" ? requestView({ sort: nextSort(layout.view.sort, focus.key, shift) }) : $.model
						}
						if (onGroup !== undefined) return key === "Enter" ? toggleGroup(onGroup) : $.model
						if (item === undefined) return $.model
						if (editable(item.id, focus.key)) return edit(item.id, focus.key, undefined, true)
						const action = item.cells?.[focus.key]?.action
						if (action !== undefined) return runCellAction(item.id, focus.key, action.id)
						return focus.key === TITLE && props.openable === true && key === "Enter"
							? $.emit(DataGridEvents.RequestedOpen({ item: item.id }))
							: $.model
					}
					case " ": {
						if (item === undefined) return $.model
						if (shift) return toggleOne(item.id, false)
						const property = propertyOf(props, focus.key)
						return property?.kind === "checkbox" ? edit(item.id, focus.key) : $.model
					}
					case "Delete":
					case "Backspace": {
						const range = rangeOf(model, layout)
						if (range !== null && !range.single) return clearRange(range)
						const property = propertyOf(props, focus.key)
						return item === undefined || property === undefined || !editable(item.id, focus.key)
							? $.model
							: commitMany(
									[{ item: item.id, key: focus.key, value: property.kind === "attachment" ? [] : null }],
									false,
								)
					}
					case "Escape": {
						// the peek card goes first, then the range, then the selection
						if (card && model.peek !== null) return $.evolve({ peek: null })
						const range = rangeOf(model, layout)
						if (range !== null && !range.single) return $.evolve({ range: null })
						return model.selected.length > 0 ? changeSelection([], null) : $.model
					}
					default:
						// a printable character starts an edit with it, as a spreadsheet does
						return item !== undefined && key.length === 1 && !mod ? edit(item.id, focus.key, key, true) : $.model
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
					: $.emit(DataGridEvents.RequestedAction({ action, items }))
			},
			ActivatedRow: ({ item }) =>
				layout.byId.has(item) && props.openable === true ? $.emit(DataGridEvents.RequestedOpen({ item })) : $.model,
			ClickedHeader: ({ key, shift }) =>
				model.resizing === null
					? requestView({ sort: nextSort(layout.view.sort, key, shift === true) }).evolve({
							focus: { item: HEADER, key },
						})
					: $.model,
			ClickedSort: ({ key, direction }) =>
				propertyOf(props, key) === undefined
					? $.model
					: requestView({ sort: direction === null ? [] : [{ key, direction }] }),
			ClickedCellAction: ({ item, key, action }) => runCellAction(item, key, action),
			CommittedEdit: ({ item, key, value }) => commit(item, key, value, false),
			UpdatedDraft: ({ text }) => $.evolve({ draft: text }),
			SubmittedDraft: () => {
				if (model.editing === null) return $.model
				const { item, key } = model.editing
				const property = propertyOf(props, key)
				if (property === undefined) return $.evolve({ editing: null })
				// a value the field can't take keeps the editor open and says what it takes
				if (key !== TITLE && invalidValue(property, parseInput(property, model.draft)) !== undefined) {
					return $.evolve({ said: takesText(property) })
				}
				// Enter saves and moves down a row, as a spreadsheet does; the last row keeps focus
				const below = layout.visible[(layout.row.get(item) ?? -2) + 1]
				const saved = commit(item, key, parseInput(property, model.draft), below === undefined)
				return below === undefined
					? saved
					: saved
							.evolve({
								focus: { item: below.id, key },
								range: null,
								scroll: { target: { _tag: "Key", key: rowKey(below.id) }, align: "nearest", id: model.seq },
							})
							.run(focusCell(below.id, key))
			},
			PressedEditorKey: ({ key, shift }) => {
				if (model.editing === null) return $.model
				const { item, key: cell, seen } = model.editing
				if (key === "Escape") {
					const shut = $.evolve({ editing: null, draft: "", query: "", targets: [], said: "" }).run(focusCell(item, cell))
					// words changed from what the cell showed as its editor opened: kept for Mod+Z, and
					// said, where the page asks
					const notice = props.droppedNotice
					return notice === undefined || seen === undefined || model.draft === inputText(seen)
						? shut
						: shut
								.evolve({ dropped: { item, key: cell, text: model.draft } })
								.send(ToastProvider, showToast({ id: `dropped:${model.nonce}.${model.seq}`, title: notice }))
				}
				if (key !== "Tab") return $.model
				// Tab saves and moves to the next cell, as a spreadsheet does
				const property = propertyOf(props, cell)
				const col = layout.cells.indexOf(cell)
				const next = layout.cells[col + (shift ? -1 : 1)] ?? cell
				const value = property === undefined ? null : parseInput(property, model.draft)
				const step =
					property === undefined || model.shortcut !== null || (cell !== TITLE && editorOf(property) === "menu")
						? $.evolve({ editing: null, shortcut: null, query: "", targets: [] })
						: commitMany(
								[item, ...model.targets].map((id) => ({ item: id, key: cell, value })),
								true,
							)
				return step.evolve({ focus: { item, key: next } }).run(focusCell(item, next))
			},
			BlurredEditor: () => {
				if (model.editing === null || model.shortcut !== null) return $.model
				const property = propertyOf(props, model.editing.key)
				return property === undefined || (model.editing.key !== TITLE && editorOf(property) === "menu")
					? $.model
					: commit(model.editing.item, model.editing.key, parseInput(property, model.draft), false)
			},
			RequestedCloseEditor: () => closeMenu(),
			PickedEditorOption: ({ value, checked }) => {
				if (model.editing === null) return $.model
				const field = model.shortcut?.field ?? model.editing.key
				const targets = model.shortcut?.targets ?? [model.editing.item, ...model.targets]
				const property = propertyOf(props, field)
				if (property === undefined) return $.evolve({ editing: null, shortcut: null })
				if (picksMany(property)) {
					// each row keeps its own other choices: the pick adds or removes this one
					const edits = targets.flatMap((id) => {
						const item = layout.byId.get(id)
						if (item === undefined) return []
						const current = shownValue(model, props, item, field)
						const list = Array.isArray(current) ? current : []
						const next = checked === false ? list.filter((v) => v !== value) : [...list.filter((v) => v !== value), value]
						return [{ item: id, key: field, value: next }]
					})
					return commitMany(edits, false)
				}
				const picked: Value =
					value === NONE ? null : property.kind === "relation" ? [value] : choiceValue(property, value)
				const back = model.focus ?? model.editing
				return commitMany(
					targets.map((id) => ({ item: id, key: field, value: picked })),
					true,
				).run(focusCell(back.item, back.key))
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
					: group !== undefined
						? $.emit(DataGridEvents.RequestedCreate({ group }))
						: // the row comes after a round trip: keys typed meanwhile are held for its name, and focus
							// stays on New row
							$.evolve({ held: { text: "", entered: false } })
								.emit(DataGridEvents.RequestedCreate({}))
								.run(HtmlCommand.focus(CreateButton, silent)),
			HeldCreateKey: ({ key }) => {
				const held = model.held
				if (held === null) return $.model
				// Enter among them saves the name as the row arrives, as Enter in its editor would
				if (key === "Enter") return held.entered ? $.model : $.evolve({ held: { ...held, entered: true } })
				if (key === "Escape") return $.evolve({ held: null })
				if (held.entered) return $.model
				return $.evolve({
					held: { ...held, text: key === "Backspace" ? Array.from(held.text).slice(0, -1).join("") : held.text + key },
				})
			},
			LeftCreate: () => ($.model.held === null ? $.model : $.evolve({ held: null })),
			// the record `focusRecord` named is in the document: its first cell takes focus, ready to
			// edit, with the keys typed on New row meanwhile, saved as its name when Enter was among them
			MountedRow: ({ item }) => {
				const held = model.held
				const here = { held: null, range: null, focus: { item, key: TITLE } }
				if (held === null || held.text === "") return $.evolve(here).run(focusCell(item, TITLE))
				// the editor opens with them, and the held keys are spent
				if (!held.entered) return $.combine(($) => edit(item, TITLE, held.text, true), ($) => $.evolve({ held: null }))
				return commit(item, TITLE, parseInput(titlePropertyOf(props), held.text), false)
					.evolve(here)
					.run(focusCell(item, TITLE))
			},
			ToggledGroup: ({ group }) => toggleGroup(group),
			PastedText: ({ text }) => {
				if (model.editing !== null || props.readOnly !== undefined) return $.model
				const range = rangeOf(model, layout)
				if (range === null) return $.model
				const lines = text.replaceAll("\r", "").split("\n")
				if (lines.at(-1) === "") lines.pop()
				// one value pasted on a range fills all of it
				if (!range.single && lines.length === 1 && !lines[0]!.includes("\t")) {
					return commitReporting(
						range.rows.flatMap((item) =>
							range.keys.flatMap((key) => {
								const property = propertyOf(props, key)
								return property === undefined ? [] : [{ item: item.id, key, value: pastedValue(property, lines[0]!) }]
							}),
						),
						"paste",
					)
				}
				const row = layout.row.get(range.rows[0]!.id) ?? 0
				const col = layout.cells.indexOf(range.keys[0]!)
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
				return commitReporting(edits, "paste")
			},
			PressedResize: ({ key, x }) => {
				const column = layout.columns.find((c) => c.key === key)
				if (column === undefined || props.resizable !== true) return $.model
				const base = widthOf(model, column)
				return $.evolve({ resizing: { key, x, base, width: base } })
			},
			MovedResize: ({ x }) => {
				if (model.resizing === null) return $.model
				const width = Math.round(Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, model.resizing.base + x - model.resizing.x)))
				return $.evolve({ resizing: { ...model.resizing, width } })
			},
			ReleasedResize: () => {
				if (model.resizing === null) return $.model
				const { key, width, base } = model.resizing
				const step = $.evolve({ resizing: null })
				return width === base
					? step
					: step.emit(DataGridEvents.RequestedView({ view: { ...layout.view, widths: { ...layout.view.widths, [key]: width } } }))
			},
			ClickedAddColumn: () =>
				props.addColumn === undefined || props.readOnly !== undefined
					? $.model
					: $.emit(DataGridEvents.RequestedAddColumn()),
			ToggledCalcMenu: ({ key, open }) =>
				open ? $.evolve({ calcMenu: key }) : model.calcMenu === key ? $.evolve({ calcMenu: null }) : $.model,
			PickedCalculation: ({ key, calculation }) => {
				const property = propertyOf(props, key)
				if (props.calculate !== true || property === undefined) return $.model
				const { [key]: _, ...rest } = layout.view.calculations ?? {}
				const fits = calculation !== null && calculationsFor(property).some((c) => c === calculation)
				if (calculation !== null && !fits) return $.model
				return requestView({ calculations: calculation === null ? rest : { ...rest, [key]: calculation } }).evolve({ calcMenu: null })
			},
			ToggledColumnMenu: ({ key, open }) =>
				open ? $.evolve({ columnMenu: key }) : model.columnMenu === key ? $.evolve({ columnMenu: null }) : $.model,
			ClickedColumnAction: ({ key, action }) =>
				propertyOf(props, key) === undefined || !(props.columnActions ?? []).some((a) => a.id === action && offersOn(a, key))
					? $.model
					: $.evolve({ columnMenu: null }).emit(DataGridEvents.RequestedColumnAction({ key, action })),
			ClickedHideColumn: ({ key }) =>
				props.hideable !== true || !props.fields.some((f) => f.key === key) || layout.view.hidden.includes(key)
					? $.model
					: requestView({ hidden: [...layout.view.hidden, key] }).evolve({ columnMenu: null }),
			ClickedFreezeColumn: ({ key }) => {
				if (props.freezable !== true) return $.model
				const at = layout.columns.findIndex((c) => c.key === key)
				if (at < 1) return $.model
				return requestView({ frozen: layout.frozen === at ? 0 : at }).evolve({ columnMenu: null })
			},
			StartedColumnDrag: ({ key }) => (props.movable === true ? $.evolve({ dragging: key }) : $.model),
			EndedColumnDrag: () => $.evolve({ dragging: null }),
			DroppedColumn: ({ key, on, after }) => {
				const order = columnOrder(key, on, after)
				const step = $.evolve({ dragging: null })
				return order === null ? step : step.emit(DataGridEvents.RequestedView({ view: { ...layout.view, order } }))
			},
			ClickedUndo: () => replay("undo"),
			ClickedRedo: () => replay("redo"),
			ClickedPeek: ({ item }) =>
				layout.index.has(item)
					? $.evolve({
							peek: item,
							focus: { item, key: model.focus?.item === item ? model.focus.key : TITLE },
						})
					: $.model,
			HoveredRow: ({ item }) => (card && model.peek !== null && model.peek !== item && layout.index.has(item) ? $.evolve({ peek: item }) : $.model),
			ClosedPeek: () => {
				if (model.peek === null) return $.model
				const back = model.focus?.item === model.peek ? model.focus : { item: model.peek, key: TITLE }
				const row = layout.at.get(back.item)
				return row === undefined
					? $.evolve({ peek: null })
					: moveTo(row, layout.cells.includes(back.key) ? back.key : TITLE).evolve({ peek: null })
			},
			SteppedPeek: ({ by }) => {
				if (model.peek === null) return $.model
				const next = layout.order[(layout.index.get(model.peek) ?? 0) + by]
				if (next === undefined) return $.model
				const key = model.focus?.key ?? TITLE
				const scroll = layout.at.has(next.id)
					? { scroll: { target: { _tag: "Key" as const, key: rowKey(next.id) }, align: "nearest" as const, id: model.seq } }
					: {}
				return $.evolve({ peek: next.id, focus: { item: next.id, key }, seq: model.seq + 1, ...scroll })
			},
			OpenedPeekRecord: () =>
				model.peek === null || props.openable !== true
					? $.model
					: $.emit(DataGridEvents.RequestedOpen({ item: model.peek })),
			RefusedEdits: ({ requests }) => {
				const toasts = refusalToasts(requests, model.pending, props.records, props.fields, props.outcomes)
				const remembered = $.evolve({ toasted: [...model.toasted, ...requests].slice(-50) })
				const [first, ...rest] = toasts
				if (first === undefined) return remembered
				let step = remembered.send(ToastProvider, first)
				for (const toast of rest) step = step.send(ToastProvider, toast)
				return step
			},
			CompletedFocus: ({ found, item, key, retry }) =>
				found || retry >= 3
					? $.model
					: $.run(HtmlCommand.waitForPaint(() => DataGridMessage.CompletedWaitForPaint({ item, key, retry: retry + 1 }))),
			CompletedWaitForPaint: ({ item, key, retry }) => $.run(focusCell(item, key, retry)),
			ChangedSort: () => $.evolve({ scroll: toTop(model.seq), seq: model.seq + 1 }),
		})
		// dropped words are forgotten once anything is edited or the focus leaves their cell
		const next = Component.StepTypeId in answer ? answer : $.set(answer)
		const { dropped, editing, focus } = next.model
		return dropped !== null && (editing !== null || focus?.item !== dropped.item || focus.key !== dropped.key)
			? next.evolve({ dropped: null })
			: next
	},
	view: (h, model) => {
		const props = h.props
		const layout = layoutOf(withLocale(h, props), model.collapsed)
		const sorts = layout.view.sort
		const columnActions = props.columnActions ?? []
		const range = rangeOf(model, layout)
		const spread = range !== null && !range.single ? range : null
		const rangeRows = new Set(spread?.rows.map((r) => r.id) ?? [])
		const rangeKeys = new Set(spread?.keys ?? [])
		const selectable = props.selectable !== false
		const editorTriggerId = h.id("editor")
		const lockIds = h.id("lock")
		const lockAnchor = `--${lockIds.replaceAll(/[^a-zA-Z0-9_-]/gu, "-")}`
		const selected = new Set(visibleSelection(model, layout))
		const refused = refusals(model.pending, props.records, props.outcomes).filter(
			(r) => !model.dismissed.includes(r.request),
		)
		const focus = effectiveFocus(layout, model.focus)
		const menuField = model.editing === null ? undefined : (model.shortcut?.field ?? model.editing.key)
		const editingProperty = menuField === undefined ? undefined : propertyOf(props, menuField)
		const editingItem = model.editing === null ? undefined : layout.byId.get(model.editing.item)
		const menuOpen =
			editingProperty !== undefined &&
			editingItem !== undefined &&
			editingProperty.key !== TITLE &&
			editorOf(editingProperty) === "menu"
		const editingValue =
			editingItem === undefined || editingProperty === undefined
				? null
				: shownValue(model, props, editingItem, editingProperty.key)
		const targetCount = model.shortcut?.targets.length ?? 1 + model.targets.length
		const cell = cellMenu(h, {
			open: menuOpen,
			property: editingProperty,
			value: editingValue,
			query: model.query,
			byKey: model.editing?.byKey === true,
			targets: targetCount,
			triggerId: editorTriggerId,
			locale: localeOf(h, props.locale),
		})
		// the lead column's width is the theme's (wider on a touch screen); 0 here stands in for it
		const widths = [
			0,
			...layout.columns.map((c) => widthOf(model, c)),
			...(props.addColumn === undefined ? [] : [ADD_WIDTH]),
		]
		// the title column narrows on a phone, so the table's width is the rest plus the title's
		const titlePixels = widthOf(model, layout.columns[0]!)
		const tableWidth = `calc(${leadOf(props)} + ${widths.reduce((total, width) => total + width, 0) - titlePixels}px + ${titleWidth(titlePixels)})`
		// a finger needs 44px, whatever height the table asks for (tdTouch draws it before this is known)
		const asked = props.rowHeight ?? (props.density === "comfortable" ? 40 : 32)
		const rowHeight = Math.max(asked, model.coarse ? 44 : 0)
		const allSelected = selectable && layout.order.length > 0 && selected.size === layout.order.length
		const peekRecord = model.peek === null ? undefined : layout.byId.get(model.peek)

		const actionBar = ActionBar(h, {
			selectable,
			count: selected.size,
			label: props.label,
			actions: props.actions,
			locale: localeOf(h, props.locale),
		})
		const noticeBar = NoticeBar(h, {
			notice: props.notice,
			said: model.said,
			refused: refused.map((r) => {
				const row = layout.byId.get(r.item)
				return { request: r.request, text: `${row?.prefix ?? row?.title ?? r.item} · ${propertyOf(props, r.key)?.label ?? r.key}: ${r.message}` }
			}),
		})
		const live = h.div
			.attrs({ "aria-live": "polite", ...sx(visuallyHidden) })
			.onMount(MeasurePointer({}).pipe(Mount.map((coarse) => DataGridMessage.CompletedMeasurePointer({ coarse }))))
			.children(model.said !== "" ? model.said : refused.length === 0 ? "" : refused.at(-1)!.message)

		const headerRow = h.tr.attrs({ role: "row", "aria-rowindex": "1" }).children(
			LeadHeader(h, { selectable, allSelected, openable: props.openable }),
			...layout.columns.map((column, i) => {
				const at = sorts.findIndex((s) => s.key === column.key)
				const sorted = at < 0 ? null : sorts[at]!.direction
				const isFocus = focus.item === HEADER && focus.key === column.key
				const isField = column.key !== TITLE
				const locked = isField ? fieldLocked(column.property) : undefined
				const actions = columnActions.filter((action) => offersOn(action, column.key))
				const hasMenu = actions.length > 0 || props.hideable === true || props.freezable === true
				const header = h.th
					.key(column.key)
					.ref(Header.at(column.key))
					.attrs({
						role: "columnheader",
						scope: "col",
						tabindex: isFocus ? "0" : "-1",
						"aria-sort": at !== 0 || sorted === null ? undefined : sorted === "asc" ? "ascending" : "descending",
						"aria-colindex": String(i + 2),
						"aria-keyshortcuts": hasMenu ? "Shift+F10" : undefined,
						title: column.property.description ?? locked,
						...sx(
							styles.th,
							i === 0 && styles.frozenTitle,
							i === 0 && props.openable && styles.frozenTitleOpenable,
							i === 0 && styles.thFrozen,
							i > 0 && column.left !== undefined && styles.frozenField,
							i > 0 && column.left !== undefined && styles.stickAt(column.left),
							i > 0 && column.left !== undefined && styles.thFrozen,
							i === layout.frozen && i > 0 && styles.frozenEdge,
							model.dragging === column.key && styles.thDragging,
							stylex.defaultMarker(),
						),
					})
					.on("focusin", DataGridMessage.FocusedCell({ item: HEADER, key: column.key }))
					.on(
						"keydown",
						(press) => {
							const { key, shift, alt, ctrl, meta } = press
							return hasMenu && !alt && !ctrl && !meta && (key === "ContextMenu" || (shift && key === "F10"))
								? DataGridMessage.ToggledColumnMenu({ key: column.key, open: true })
								: gridKey(model)(press)
						},
						{ preventDefault: true },
					)
					.on("click", ({ shift }) => DataGridMessage.ClickedHeader({ key: column.key, shift }))
				const movableHeader =
					props.movable === true && isField
						? header
								.draggable({ [COLUMN_DRAG]: column.key })
								.on("dragstart", DataGridMessage.StartedColumnDrag({ key: column.key }))
								.on("dragend", DataGridMessage.EndedColumnDrag())
								.dropTarget({ accepts: [COLUMN_DRAG], dropEffect: "move" })
								.on("drop", ({ data, x, width }) =>
									data[COLUMN_DRAG] === undefined
										? undefined
										: DataGridMessage.DroppedColumn({ key: data[COLUMN_DRAG], on: column.key, after: x > width / 2 }),
								)
						: header
				return movableHeader.children(
						h.span.attrs(sx(styles.thInner)).children(
							h.span
								.attrs({ "aria-hidden": "true", ...sx(styles.kind) })
								.children(isField ? (column.property.ai !== undefined ? "✦" : kindGlyph[column.property.kind]) : kindGlyph.text),
							h.span.attrs(sx(styles.thLabel, numeric(column.property) && styles.thLabelEnd)).children(column.property.label),
							locked !== undefined &&
								h.span
									.attrs({ role: "img", "aria-label": t(h, "table.readOnly"), title: locked, ...sx(styles.locked) })
									.children(isComputedKind(column.property.kind) ? "" : "🔒︎"),
							isField &&
								isComputedKind(column.property.kind) &&
								column.property.error !== undefined &&
								h.span
									.attrs({ role: "img", "aria-label": t(h, "table.errorError", { error: column.property.error }), title: column.property.error, ...sx(styles.headError) })
									.children("!"),
							sorted !== null &&
								h.span
									.attrs({ "aria-hidden": "true", ...sx(styles.sortMark) })
									.children(`${sorted === "asc" ? "↑" : "↓"}${sorts.length > 1 ? String(at + 1) : ""}`),
							hasMenu &&
								PopoverTrigger(h, { target: h.id("column-menu", column.key), style: styles.headerMenu })
									.attrs({
										tabindex: "-1",
										"aria-label": t(h, "table.labelColumnMenu", { label: column.property.label }),
										"aria-haspopup": "dialog",
										"aria-expanded": `${model.columnMenu === column.key}`,
										title: t(h, "table.columnMenuShiftF"),
									})
									// its own (empty) handler keeps the press from sorting the column; the popover still opens
									.on("click", () => undefined)
									.on("keydown", () => undefined)
									.children("▾"),
						),
						hasMenu &&
							Popover(h, {
								id: h.id("column-menu", column.key),
								open: model.columnMenu === column.key,
								onOpenChange: (open) => DataGridMessage.ToggledColumnMenu({ key: column.key, open }),
								label: t(h, "table.labelColumn", { label: column.property.label }),
								children: [
									...actions.map((a, index) =>
										h.button
											.key(a.id)
											.attrs({
												type: "button",
												autofocus: index === 0 ? "" : undefined,
												...sx(styles.menuAction, a.tone === "danger" && styles.menuDanger),
											})
											.on("click", DataGridMessage.ClickedColumnAction({ key: column.key, action: a.id }))
											.children(a.label),
									),
									props.freezable === true &&
										isField &&
										h.button
											.key(":freeze")
											.attrs({
												type: "button",
												autofocus: actions.length === 0 ? "" : undefined,
												...sx(styles.menuAction),
											})
											.on("click", DataGridMessage.ClickedFreezeColumn({ key: column.key }))
											.children(layout.frozen === i ? t(h, "table.unfreezeColumns") : t(h, "table.freezeUpToHere")),
									props.hideable === true &&
										isField &&
										h.button
											.key(":hide")
											.attrs({
												type: "button",
												autofocus: actions.length === 0 && props.freezable !== true ? "" : undefined,
												...sx(styles.menuAction),
											})
											.on("click", DataGridMessage.ClickedHideColumn({ key: column.key }))
											.children(t(h, "table.hideField")),
								],
								// Let these native buttons handle their keys instead of the grid.
							}).on("keydown", () => undefined),
						props.resizable === true &&
							Resizer(h, { key: column.key, resizing: model.resizing?.key }),
					)
			}),
			props.addColumn !== undefined &&
				AddColumnHeader(h, { label: props.addColumn, editable: props.readOnly === undefined, columns: layout.columns.length }),
		)

		// under the records, what each column adds up to over the rows the filter lets through
		const counted = props.calculate === true ? filterItems(props.records, layout.view.filter, props.fields) : []
		const calcRow = props.calculate === true && props.loading !== true &&
			h.tfoot.children(h.tr.attrs({ role: "row", "aria-label": t(h, "table.calculations") }).children(
				h.td.key(":lead").attrs({ role: "gridcell", ...sx(styles.calcCell, styles.lead, styles.frozenLead, styles.calcFrozen) }),
				...layout.columns.map((column, i) => {
					const picked = calculationOf(layout.view.calculations, column.property)
					const result = picked === undefined ? null : calculate(picked, column.property, counted, localeOf(h, props.locale))
					const menuId = h.id("calc-menu", column.key)
					const words = picked === undefined ? t(h, "table.calculate") : `${calculationLabels[picked].short} ${result ?? "–"}`
					return h.td
						.key(column.key)
						.attrs({
							role: "gridcell",
							...sx(
								styles.calcCell,
								i === 0 && styles.frozenTitle,
								i === 0 && styles.calcFrozen,
								i > 0 && column.left !== undefined && styles.frozenField,
								i > 0 && column.left !== undefined && styles.stickAt(column.left),
								i > 0 && column.left !== undefined && styles.calcFrozen,
							),
						})
						.children(
							props.readOnly === undefined
								? PopoverTrigger(h, { target: menuId, style: picked === undefined ? [styles.calcButton, styles.calcEmpty] : styles.calcButton })
									.attrs({
										"aria-label": picked === undefined ? t(h, "table.calculateLabel", { label: column.property.label }) : `${column.property.label}: ${words}`,
										"aria-haspopup": "dialog",
										"aria-expanded": `${model.calcMenu === column.key}`,
									})
									.on("keydown", () => undefined)
									.children(words)
								: picked !== undefined && h.span.attrs(sx(styles.calcButton)).children(words),
							props.readOnly === undefined && Popover(h, {
								id: menuId,
								open: model.calcMenu === column.key,
								onOpenChange: (open) => DataGridMessage.ToggledCalcMenu({ key: column.key, open }),
								side: "top", align: "start",
								label: t(h, "table.calculateLabel", { label: column.property.label }),
								children: [null, ...calculationsFor(column.property)].map((c, index) =>
									h.button
										.key(c ?? ":none")
										.attrs({ type: "button", autofocus: (c ?? undefined) === picked || (index === 0 && picked === undefined) ? "" : undefined, "aria-pressed": (c ?? undefined) === picked ? "true" : "false", ...sx(styles.menuAction) })
										.on("click", DataGridMessage.PickedCalculation({ key: column.key, calculation: c }))
										.children(c === null ? t(h, "table.noCalculation") : calculationLabels[c].menu),
								),
							}).on("keydown", () => undefined),
						)
				}),
				props.addColumn !== undefined && h.td.key(":add").attrs({ role: "gridcell", ...sx(styles.calcCell) }),
			))

		const colgroup = h.colgroup.children(
			// keyed as the cells are, by column: a column added takes a new one, and none is handed another's width
			h.col.key(":lead").attrs(sx(styles.width(leadOf(props)))),
			...layout.columns.map((c, i) =>
				h.col.key(c.key).attrs(sx(styles.width(i === 0 ? titleWidth(widthOf(model, c)) : `${widthOf(model, c)}px`))),
			),
			...(props.addColumn === undefined ? [] : [h.col.key(":add").attrs(sx(styles.width(`${ADD_WIDTH}px`)))]),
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
											.children(h.div.attrs(sx(styles.skeleton, styles.width(`${40 + ((r * 7 + c * 13) % 45)}%`)))),
									),
								),
							),
						),
					),
				),
			)
		}

		/** what a cell shows when it isn't being edited */
		const display = (item: Item, property: Property, value: Value) =>
			CellDisplay(h, { item, property, value, nested: layout.nested, locale: localeOf(h, props.locale) })

		const cellView = (item: Item, column: Column, index: number, stop: string) => {
			const { key, property } = column
			const shown = shownEdit(model.pending, props.outcomes, item, key)
			const value = shown._tag === "Pending" ? shown.value : readValue(item, key)
			const locked = lockedReason(props, item, key)
			const isFocus = stop === item.id && focus.key === key
			const editing = model.editing?.item === item.id && model.editing.key === key
			const state = item.cells?.[key]
			const isTitle = key === TITLE
			const computedError = isComputedKind(property.kind) && (property.error !== undefined || state?.status === "error")
			// a reason this one cell can't be edited (the whole grid's says so in the footer)
			const lockNote =
				locked !== undefined && locked !== props.readOnly && !isComputedKind(property.kind) && !editing ? locked : undefined
			const lockId = lockNote === undefined ? undefined : `${lockIds}-${index}-${layout.index.get(item.id) ?? 0}`
			const inner = h.span.attrs(sx(styles.cellInner)).children(
				h.span
					.attrs(sx(styles.cellValue, numeric(property) && styles.numberCell))
					.children(...display(item, property, value)),
				CellMarks(h, computedError ? undefined : state),
				state?.action !== undefined &&
					h.button
						.attrs({ type: "button", tabindex: "-1", ...sx(styles.cellButton) })
						.on("click", DataGridMessage.ClickedCellAction({ item: item.id, key, action: state.action.id }))
						// Leave native button activation to the browser when the button has focus.
						.on("keydown", () => undefined)
						.children(state.action.label),
			)
			const content = editing
				? CellEditor(h, { property, draft: model.draft, shown: value, title: isTitle })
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
								.on("click", DataGridMessage.DoubleClickedCell({ item: item.id, key })),
							CellMarks(h, state),
						)
					: inner
			const cell = h.td
				.key(key)
				.ref(cellRef(item.id, key))
				.attrs({
					role: isTitle ? "rowheader" : "gridcell",
					tabindex: isFocus && !editing ? "0" : "-1",
					"aria-colindex": String(index + 2),
					"aria-readonly": locked === undefined ? undefined : "true",
					"aria-busy": shown._tag === "Pending" || state?.status === "generating" ? "true" : undefined,
					"aria-invalid": shown._tag === "Refused" || computedError ? "true" : undefined,
					"aria-describedby": lockId,
					title:
						shown._tag === "Refused" ? shown.message : (computedError ? (property.error ?? state?.note) : (((state?.changed === undefined ? undefined : t(h, "table.changedByChanged", { changed: state.changed })) ?? state?.note) ?? (state?.setBy === undefined ? undefined : t(h, "table.setByLabel", { label: state.setBy.label })))),
					...sx(
						stylex.defaultMarker(),
						isFocus && lockNote !== undefined && styles.anchor(lockAnchor),
						styles.td,
						isTitle && styles.frozenTitle,
						isTitle && props.openable && styles.frozenTitleOpenable,
						!isTitle && column.left !== undefined && styles.frozenField,
						!isTitle && column.left !== undefined && styles.stickAt(column.left),
						!isTitle && index === layout.frozen && styles.frozenEdge,
						rangeRows.has(item.id) && rangeKeys.has(key) && styles.tdInRange,
						editing && styles.tdEditing,
						shown._tag === "Pending" && styles.tdPending,
						shown._tag === "Refused" && styles.tdRefused,
						state?.changed !== undefined && styles.tdChanged,
						locked !== undefined && !isTitle && !isComputedKind(property.kind) && styles.tdLocked,
					),
				})
			// the record `focusRecord` names reports its first cell once it's in the document
			return (index === 0 && props.focusRecord === item.id
				? cell.onMount(RowMounted({ item: item.id }).pipe(Mount.map((item) => DataGridMessage.MountedRow({ item }))))
				: cell)
				.on("focusin", DataGridMessage.FocusedCell({ item: item.id, key }))
				.on("pointerdown", ({ shift, button }) =>
					button === 0 ? DataGridMessage.PressedCell({ item: item.id, key, shift }) : undefined,
				)
				.on("pointerenter", () => (model.selecting ? DataGridMessage.EnteredCell({ item: item.id, key }) : undefined))
				.on("click", ({ shift }) => DataGridMessage.ClickedCell({ item: item.id, key, shift }))
				.on("dblclick", DataGridMessage.DoubleClickedCell({ item: item.id, key }))
				.children(
					content,
					lockId !== undefined &&
						// the cell's description for a screen reader, and a tip under the cell while it has focus
						h.span
							.attrs({
								id: lockId,
								"aria-hidden": "true",
								...sx(styles.lockTip, isFocus && styles.lockTipAnchor(lockAnchor)),
							})
							.children(lockNote),
				)
		}

		const root = h.div
			.attrs({ "data-uicontext-collection": "", ...sx(styles.root, model.selecting && styles.stretching) })
			.on("pointerup", DataGridMessage.ReleasedPointer())
			.on("pointercancel", DataGridMessage.ReleasedPointer())
			.onMount(RestoreCollectionFocus())
		return root.children(
			actionBar,
			noticeBar,
			live,
			Menu(h, {
				...cell.menu,
				view: (menu) => {
					const groupView = (entry: Extract<Entry, { _tag: "Group" }>, element: ReturnType<typeof rowElement>, stop: string) => {
						const { group } = entry
						const id = groupKey(group.value)
						const option = layout.grouped === undefined ? undefined : optionOf(layout.grouped, group.value)
						return element
							.attrs({ "aria-level": "1", "aria-expanded": `${!entry.collapsed}`, ...sx(styles.groupRow) })
							.children(
								h.td
									.ref(cellRef(id, ""))
									.attrs({
										role: "gridcell",
										colspan: String(widths.length),
										tabindex: stop === id ? "0" : "-1",
										"aria-label": `${(layout.grouped?.label ?? t(h, "table.group"))}: ${group.label}, ${countLabel(h, group.items.length, "row", localeOf(h, props.locale))}`,
										...sx(styles.groupCell),
									})
									.on("focusin", DataGridMessage.FocusedCell({ item: id, key: focus.key }))
									.on("click", DataGridMessage.ToggledGroup({ group: group.value }))
									.children(
										h.span.attrs(sx(styles.groupInner)).children(
											h.span
												.attrs({
													"aria-hidden": "true",
													// drawn, so the row is named by its group alone
													...sx(styles.chevron, styles.chevronGlyph, entry.collapsed && styles.chevronClosed),
												}),
											option?.tone !== undefined
												? Pill(h, option)
												: [group.glyph !== undefined && GlyphView(h, group.glyph), h.span.children(group.label)],
											// a word break before the count; the flex row drops it
											" ",
											h.span.attrs(sx(styles.groupCount)).children(String(group.items.length)),
											props.create !== undefined &&
												props.readOnly === undefined &&
												h.button
													.attrs({
														type: "button",
														tabindex: "-1",
														"aria-label": t(h, "table.createInLabel", { create: props.create, label: group.label }),
														title: props.create,
														...sx(styles.groupAdd),
													})
													.on("click", DataGridMessage.ClickedCreate({ group: group.value }))
													.children("+"),
										),
									),
							)
					}
					const rowView = (item: Item, element: ReturnType<typeof rowElement>, stop: string) => {
						const isSelected = selected.has(item.id)
						const index = (layout.numbers.get(item.id) ?? 1) - 1
						const cells = layout.columns.map((column, i) => {
							const editingMenu = menuOpen && model.editing?.item === item.id && model.editing.key === column.key
							if (!editingMenu) return cellView(item, column, i, stop)
							const value = shownValue(model, props, item, column.key)
							const anchorsField = column.key === editingProperty.key
							return h.td
								.key(column.key)
								.ref(cellRef(item.id, column.key))
								.attrs({
									role: column.key === TITLE ? "rowheader" : "gridcell",
									tabindex: "-1",
									"aria-colindex": String(i + 2),
									...sx(
										styles.td,
										styles.tdEditing,
										column.key === TITLE && styles.frozenTitle,
										column.key === TITLE && props.openable && styles.frozenTitleOpenable,
										column.key !== TITLE && column.left !== undefined && styles.frozenField,
										column.key !== TITLE && column.left !== undefined && styles.stickAt(column.left),
									),
								})
								.children(
									menu
										// the id goes on the element passed in: Menu reads it there to match `triggerId`
										.trigger({ element: h.button.attr("id", editorTriggerId) })
										.attrs({
											"aria-label":
												targetCount > 1 ? t(h, "table.labelForFormatcount", { label: editingProperty.label, formatCount: countLabel(h, targetCount, "row", localeOf(h, props.locale)) }) : `${editingProperty.label}: ${(formatValue(editingProperty, editingValue, localeOf(h, props.locale)) || t(h, "table.empty"))}`,
											...sx(styles.trigger),
										})
										.children(
											anchorsField
												? ValueView(h, { property: column.property, value, locale: localeOf(h, props.locale) })
												: display(item, column.property, value),
										),
								)
						})
						return element
							.attrs({
								"aria-selected": selectable ? `${isSelected}` : undefined,
								"aria-disabled": item.locked === undefined ? undefined : "true",
								"aria-level": layout.nested !== undefined ? String((layout.grouped === undefined ? 1 : 2) + (layout.nested.get(item.id)?.depth ?? 0)) : layout.grouped === undefined ? undefined : "2",
								"aria-expanded": (layout.nested?.get(item.id)?.children ?? 0) > 0 ? `${layout.nested?.get(item.id)?.folded !== true}` : undefined,
								...sx(
									stylex.defaultMarker(),
									styles.row,
									rowHeight !== 32 && styles.rowHeight(`${rowHeight}px`),
									isSelected && styles.rowSelected,
									model.peek === item.id && styles.rowPeeked,
								),
							})
							.on("pointerenter", ({ pointerType }) => (pointerType === "mouse" && model.peek !== null ? DataGridMessage.HoveredRow({ item: item.id }) : undefined))
							.children(
								h.td
									.key(":lead")
									.attrs({ role: "gridcell", ...sx(styles.td, styles.lead, props.openable && styles.leadOpenable, styles.frozenLead, asked === 32 ? styles.tdCoarse : styles.tdTouch) })
									// the row number puts focus on the row's first cell; its checkbox selects
									.on("click", DataGridMessage.ClickedRowNumber({ item: item.id }))
									.children(
										h.span.attrs(sx(styles.leadInner)).children(
											(selectable ? h.label : h.span).attrs(sx(styles.slot, selectable && styles.hit)).children(
												h.span.attrs(sx(styles.slotPart, selectable && styles.rowNumber)).children(String(index + 1)),
												selectable &&
													h.input
														.attrs({
															type: "checkbox",
															tabindex: "-1",
															"aria-label": t(h, "table.selectTitle", { title: item.title }),
															...sx(styles.check, styles.slotPart, styles.revealed),
														})
														.checked(isSelected)
														.on("click", ({ shift }) => DataGridMessage.ClickedSelect({ item: item.id, shift })),
											),
											h.span.attrs(sx(styles.rowTools)).children(
												h.button
													.attrs({
														type: "button",
														tabindex: "-1",
														"aria-label": t(h, "table.peekAtValue", { value: (item.title === "" ? t(h, "table.untitled") : item.title) }),
														title: t(h, "table.peekSpace"),
														...sx(styles.open, styles.revealed),
													})
													.on("click", DataGridMessage.ClickedPeek({ item: item.id }))
													.children(PeekGlyph(h)),
												props.openable === true &&
													h.button
														.attrs({
															type: "button",
															tabindex: "-1",
															"aria-label": t(h, "table.openTitle", { title: item.title }),
															title: t(h, "table.open"),
															...sx(styles.open, styles.revealed),
														})
														.on("click", DataGridMessage.ActivatedRow({ item: item.id }))
														.children("⤢"),
											),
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
						key: `rows:${layout.view.groupBy ?? ""}`,
						props: virtualProps,
						view: (virtualList) => {
							const stop = focus.item === HEADER ? HEADER : idOf(layout.entries[tabStopOf(virtualList.items, layout.at.get(focus.item) ?? -1)])
							return virtualList
								.viewport(h.div)
								.attrs(sx(styles.viewport, styles.scrollPad(layout.frozenEdge)))
								.onMount(KeepScrollOnMove())
								.children(
									virtualList
										.table(h.table)
										.attrs({
											role: layout.grouped === undefined && layout.nested === undefined ? "grid" : "treegrid",
											"aria-label": props.label,
											"aria-colcount": String(layout.columns.length + 1),
											"aria-multiselectable": selectable ? "true" : undefined,
											"aria-readonly": props.readOnly === undefined ? undefined : "true",
											...sx(styles.table, styles.width(tableWidth)),
										})
										.on("keydown", gridKey(model), { preventDefault: true })
										.on("paste", ({ text }) => DataGridMessage.PastedText({ text }))
										.children(
											colgroup,
											h.thead.children(headerRow),
											virtualList.list(h.tbody).children(
												...virtualList.items.map((index) => {
													const entry = layout.entries[index]!
													const element = virtualList.item({ element: rowElement(layout.keys[index]!), index })
													return entry._tag === "Group" ? groupView(entry, element, stop) : rowView(entry.item, element, stop)
												}),
											),
											calcRow,
										),
									// the caller's own empty state, when it passes `slots.empty`, replaces this one
									layout.order.length === 0 && h.div.attrs(sx(slot.box)).children(h.slots.empty),
									layout.order.length === 0 &&
										h.div.attrs(sx(slot.fallback)).children(EmptyState(
											h,
											props.empty?.hint === undefined
												? { title: props.empty?.title ?? t(h, "table.noRows"), density: "compact" }
												: { title: props.empty.title, hint: props.empty.hint, density: "compact" },
										)),
									props.create !== undefined &&
										props.readOnly === undefined &&
									AddRow(h, { label: props.create, held: model.held !== null }),
									cell.popup(menu),
								)
						},
					})
				},
			}),
			h.div
				.attrs(sx(styles.footer))
				.children(
					countLabel(h, layout.order.length, "row", localeOf(h, props.locale)),
					layout.order.length < props.records.length &&
						h.span.children(t(h, "table.formatFilteredOut", { format: new Intl.NumberFormat(localeOf(h, props.locale)).format(props.records.length - layout.order.length) })),
					props.readOnly !== undefined && h.span.children(`· ${props.readOnly}`),
					h.span.attrs({ ...sx(liveRegion.quiet), "aria-live": "polite" }).children(spread !== null ? rangeSummary(spread, withLocale(h, props), model) : null),
					props.readOnly === undefined &&
						(model.history.length > 0 || model.future.length > 0) &&
						h.span.attrs(sx(styles.footerTools)).children(
							h.button
								.attrs({
									type: "button",
									disabled: model.history.length === 0 ? "" : undefined,
									"aria-keyshortcuts": "Control+Z Meta+Z",
									title: t(h, "table.undoModZ"),
									...sx(styles.footerButton),
								})
								.on("click", DataGridMessage.ClickedUndo())
								.children(t(h, "table.undo")),
							h.button
								.attrs({
									type: "button",
									disabled: model.future.length === 0 ? "" : undefined,
									"aria-keyshortcuts": "Control+Shift+Z Meta+Shift+Z",
									title: t(h, "table.redoModShiftZ"),
									...sx(styles.footerButton),
								})
								.on("click", DataGridMessage.ClickedRedo())
								.children(t(h, "table.redo")),
						),
				),
			Peek(h, {
				record: peekRecord,
				fields: visibleFields(props.fields, layout.view),
				shown: (record, key) => shownValue(model, props, record, key),
				...(peekRecord === undefined
					? {}
					: { position: { index: layout.index.get(peekRecord.id) ?? 0, count: layout.order.length } }),
				locale: localeOf(h, props.locale),
				onClose: DataGridMessage.ClosedPeek(),
				...(props.openable === true ? { onOpen: DataGridMessage.OpenedPeekRecord() } : {}),
				onStep: (by) => DataGridMessage.SteppedPeek({ by }),
				variant: props.peek ?? "card",
			}),
		)
	},
}).pipe(Component.provide(browserClipboardLayer))

// ---------------------------------------------------------------------------
// Earlier names, kept so code written against them still builds. `Table` now names the plain
// read-only table in Table.ts, so the grid itself has no alias.
// ---------------------------------------------------------------------------

/** @deprecated Renamed `DataGridProps`. */
export const TableProps = DataGridProps
/** @deprecated Renamed `DataGridProps`. */
export type TableProps = DataGridProps
/** @deprecated Renamed `DataGridModel`. */
export const TableModel = DataGridModel
/** @deprecated Renamed `DataGridModel`. */
export type TableModel = DataGridModel
/** @deprecated Renamed `DataGridMessage`. */
export const TableMessage = DataGridMessage
/** @deprecated Renamed `DataGridMessage`. */
export type TableMessage = DataGridMessage
/** @deprecated Renamed `DataGridEvents`. */
export const TableEvents = DataGridEvents
/** @deprecated Renamed `DataGridEvents`. */
export type TableEvents = DataGridEvents
