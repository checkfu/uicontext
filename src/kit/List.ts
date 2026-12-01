import { Component, UiSchema } from "@effect/ui"
import { Html, HtmlCommand } from "@effect/ui/html"
import { Menu, VirtualList, VirtualListScrollTo } from "@effect/ui-kit"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import * as Agent from "../agent/Agent.ts"
import { buttonStyle } from "../Button.ts"
import { GlyphView } from "../Glyph.ts"
import { EmptyState } from "../Layout.ts"
import { sx } from "../Sx.ts"
import { color, font, motion, radius, shadow, space } from "../tokens.stylex.ts"
import { RestoreCollectionFocus } from "./CollectionFocus.ts"
import {
	BusyMark,
	CellMarks,
	Edit,
	formatValue,
	type Group,
	groupItems,
	inputText,
	invalidValue,
	Item,
	ItemAction,
	isEmpty,
	Outcome,
	parseInput,
	Property,
	prunePending,
	readValue,
	refusals,
	sameValue,
	shownEdit,
	Sort,
	TITLE,
	sortItems,
	Value,
	ValueView,
} from "./Property.ts"
import { makeRequestNonce } from "./RequestNonce.ts"

// K-LIST: grouped, sorted rows with inline property edits and multi-select. Rows are a WAI-ARIA
// treegrid: one Tab stop, arrows move between rows and cells, Enter opens a row or edits a cell,
// Space or x selects, Shift extends, Escape clears. Only the rows near the visible part are
// rendered (the kit's VirtualList), so a list of ten thousand rows costs what forty do.
//
// The app owns the items, their order and grouping (as props), and every write. An edit is a
// request: the cell shows the asked-for value at once, `RequestedEdit` carries a request id, and the
// app answers through `outcomes`: a refusal puts the old value back and shows the sentence inline.

/** Which properties a row shows, and where: before the title (a status ring) or after it. */
export const ListColumn = Schema.Struct({
	key: Schema.String,
	at: Schema.optional(Schema.Literals(["start", "end"])),
	/** only the value's glyph, as in a dense row */
	compact: Schema.optional(Schema.Boolean),
})
export type ListColumn = typeof ListColumn.Type

export const ListProps = Schema.Struct({
	/** the list's accessible name: "Issues" */
	label: Schema.String,
	/** this list's id for agents, unique on the page; `list:<label>` by default */
	agentId: Schema.optional(Schema.String),
	items: Schema.Array(Item),
	properties: Schema.Array(Property),
	/** which properties each row shows; every property, after the title, by default */
	columns: Schema.optional(Schema.Array(ListColumn)),
	/** a property key to group the rows by, in its choices' order */
	groupBy: Schema.optional(Schema.NullOr(Schema.String)),
	/** the order within groups; the items' own order when absent */
	sort: Schema.optional(Schema.NullOr(Sort)),
	/** shows a checkbox per row and the action bar; true by default */
	selectable: Schema.optional(Schema.Boolean),
	/** what the action bar offers for the selected rows */
	actions: Schema.optional(Schema.Array(ItemAction)),
	/** rows can be moved with Alt+Arrow keys or dragged, for a manually ordered list */
	reorderable: Schema.optional(Schema.Boolean),
	loading: Schema.optional(Schema.Boolean),
	/** the empty state; `create` adds a button that emits `RequestedCreate` */
	empty: Schema.optional(
		Schema.Struct({
			title: Schema.String,
			hint: Schema.optional(Schema.String),
			create: Schema.optional(Schema.String),
		}),
	),
	/** the app's answers to edit requests */
	outcomes: Schema.optional(Schema.Array(Outcome)),
	/** a sentence about the last bulk action: "2 issues couldn't be archived: they're locked" */
	notice: Schema.optional(Schema.NullOr(Schema.String)),
	/** a row's height in pixels until measured; 36 by default */
	rowHeight: Schema.optional(Schema.Number),
	/** for Intl formatting and sorting; the browser's language by default */
	locale: Schema.optional(Schema.String),
})
export type ListProps = typeof ListProps.Type

const Focus = Schema.Struct({ item: Schema.String, key: Schema.String })

export const ListModel = Schema.Struct({
	/** request prefix reserved for this instance */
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
	collapsed: Schema.Array(Schema.String),
	scroll: Schema.NullOr(VirtualListScrollTo),
	dragging: Schema.NullOr(Schema.String),
})
export type ListModel = typeof ListModel.Type

export const ListMessage = UiSchema.TaggedEnum({
	FocusedCell: { item: Schema.String, key: Schema.String },
	ClickedCell: { item: Schema.String, key: Schema.String },
	PressedKey: { key: Schema.String, shift: Schema.Boolean, alt: Schema.Boolean, mod: Schema.Boolean },
	ClickedSelect: { item: Schema.String, shift: Schema.Boolean },
	RequestedSelection: { items: Schema.Array(Schema.String) },
	ClickedClearSelection: {},
	ClickedAction: { action: Schema.String },
	ToggledGroup: { group: Schema.String },
	ActivatedRow: { item: Schema.String },
	CommittedEdit: { item: Schema.String, key: Schema.String, value: Value },
	UpdatedDraft: { text: Schema.String },
	SubmittedDraft: {},
	PressedEditorEscape: {},
	BlurredEditor: {},
	RequestedCloseEditor: {},
	PickedEditorOption: { value: Schema.String, checked: Schema.optional(Schema.Boolean) },
	RequestedEditorQuery: { query: Schema.String },
	ClickedDismissRefusal: { request: Schema.String },
	ClickedCreate: {},
	MovedRow: { item: Schema.String, before: Schema.NullOr(Schema.String) },
	StartedDrag: { item: Schema.String },
	EndedDrag: {},
	DroppedRow: { item: Schema.String, on: Schema.String, below: Schema.Boolean },
	CompletedFocus: { found: Schema.Boolean, item: Schema.String, key: Schema.String, retry: Schema.Number },
	CompletedWaitForPaint: { item: Schema.String, key: Schema.String, retry: Schema.Number },
})
export type ListMessage = typeof ListMessage.Type

export const ListEvents = UiSchema.TaggedEnum({
	/** one cell's new value; answer through `outcomes` with the same `request` */
	RequestedEdit: { request: Schema.String, item: Schema.String, key: Schema.String, value: Value },
	RequestedOpen: { item: Schema.String },
	RequestedAction: { action: Schema.String, items: Schema.Array(Schema.String) },
	/** move `item` before `before`, or to the end when it's null */
	RequestedReorder: { item: Schema.String, before: Schema.NullOr(Schema.String) },
	RequestedCreate: {},
	/** the selection changed */
	Selected: { items: Schema.Array(Schema.String) },
})
export type ListEvents = typeof ListEvents.Type

const NONE = ":none"
const DRAG_TYPE = "application/x-list-row"

// --- layout ----------------------------------------------------------------------------------------

type Entry =
	| { readonly _tag: "Group"; readonly group: Group; readonly collapsed: boolean }
	| { readonly _tag: "Row"; readonly item: Item; readonly group: string | null }

interface Layout {
	readonly entries: ReadonlyArray<Entry>
	readonly keys: ReadonlyArray<string>
	readonly at: ReadonlyMap<string, number>
	readonly byId: ReadonlyMap<string, Item>
	/** the rows in display order, collapsed ones included */
	readonly order: ReadonlyArray<Item>
	readonly columns: ReadonlyArray<{ readonly column: ListColumn; readonly property: Property }>
	/** cell keys in the order arrows visit them */
	readonly cells: ReadonlyArray<string>
	readonly grouped: Property | undefined
}

const rowKey = (id: string) => `r:${id}`
const groupKey = (value: string) => `g:${value}`

// Layout is derived from props on every render and every update. Sorting and grouping thousands of
// rows on each keystroke would be wasteful. All properties can affect grouping, sorting or columns.
const layouts = new WeakMap<ReadonlyArray<Item>, { readonly key: string; readonly properties: ListProps["properties"]; readonly layout: Layout }>()

const layoutOf = (props: ListProps, collapsed: ReadonlyArray<string>): Layout => {
	const cacheKey = JSON.stringify([
		props.sort,
		props.groupBy,
		props.columns,
		collapsed,
		props.locale,
	])
	const cached = layouts.get(props.items)
	if (
		cached !== undefined &&
		cached.key === cacheKey &&
		cached.properties === props.properties
	) {
		return cached.layout
	}
	const columns = (props.columns ?? props.properties.map((p): ListColumn => ({ key: p.key }))).flatMap((column) => {
		const property = props.properties.find((p) => p.key === column.key)
		return property === undefined ? [] : [{ column, property }]
	})
	const cells = [
		...columns.filter((c) => c.column.at === "start").map((c) => c.property.key),
		TITLE,
		...columns.filter((c) => c.column.at !== "start").map((c) => c.property.key),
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
			entries.push({ _tag: "Row", item, group: null })
			order.push(item)
		}
	} else {
		for (const group of groupItems(sorted, grouped, { locale: props.locale })) {
			const closed = collapsed.includes(group.value)
			entries.push({ _tag: "Group", group, collapsed: closed })
			for (const item of group.items) {
				order.push(item)
				if (!closed) entries.push({ _tag: "Row", item, group: group.value })
			}
		}
	}
	const layout: Layout = {
		entries,
		keys: entries.map((e) => (e._tag === "Group" ? groupKey(e.group.value) : rowKey(e.item.id))),
		at: new Map(entries.map((e, index) => [e._tag === "Group" ? groupKey(e.group.value) : e.item.id, index])),
		byId: new Map(props.items.map((i) => [i.id, i])),
		order,
		columns,
		cells,
		grouped,
	}
	layouts.set(props.items, { key: cacheKey, properties: props.properties, layout })
	return layout
}

const effectiveFocus = (layout: Layout, focus: ListModel["focus"]): ListModel["focus"] => {
	const index = focus === null ? undefined : layout.at.get(focus.item)
	if (focus !== null && index !== undefined) {
		const key = layout.entries[index]?._tag === "Row" && layout.cells.includes(focus.key) ? focus.key : TITLE
		return key === focus.key ? focus : { item: focus.item, key }
	}
	const first = layout.entries[0]
	return first === undefined
		? null
		: { item: first._tag === "Group" ? groupKey(first.group.value) : first.item.id, key: TITLE }
}

const propertyOf = (props: ListProps, key: string) => props.properties.find((p) => p.key === key)

/** Why a cell can't be edited, or undefined when it can. */
const lockedReason = (props: ListProps, item: Item, key: string): string | undefined => {
	if (key === TITLE) return "The title is edited on the item's page."
	const property = propertyOf(props, key)
	if (property === undefined) return `There's no property ${key}.`
	return item.locked ?? property.readOnly ?? item.cells?.[key]?.locked
}

const menuKind = (property: Property) =>
	property.kind === "select" || property.kind === "person" || property.kind === "multiSelect"

/** What a cell shows now: the asked-for value while a request is out, else the app's. */
const shownValue = (model: ListModel, props: ListProps, item: Item, key: string): Value => {
	const shown = shownEdit(model.pending, props.outcomes, item, key)
	return shown._tag === "Pending" ? shown.value : readValue(item, key)
}

const visibleSelection = (model: ListModel, layout: Layout) => model.selected.filter((id) => layout.byId.has(id))

// --- update helpers ----------------------------------------------------------------------------------

const Cell = Html.ref("List.cell", "div")
const Editor = Html.ref("List.editor", "input")
const cellRef = (item: string, key: string) => Cell.at(`${item}\u0001${key}`)

const focusCell = (item: string, key: string, retry = 0) =>
	HtmlCommand.focus(cellRef(item, key), ({ found }) => ListMessage.CompletedFocus({ found, item, key, retry }))

const silent = () => Component.noop

/** The rows between the anchor and `to`, in display order. */
const range = (layout: Layout, from: string | null, to: string): ReadonlyArray<string> => {
	const ids = layout.entries.flatMap((e) => (e._tag === "Row" ? [e.item.id] : []))
	const a = from === null ? -1 : ids.indexOf(from)
	const b = ids.indexOf(to)
	if (a < 0 || b < 0) return [to]
	return ids.slice(Math.min(a, b), Math.max(a, b) + 1)
}

// --- the agent contract ----------------------------------------------------------------------------------

const SNAPSHOT_ROWS = 12

const ListAgent = Agent.contract({
	component: "List",
	message: ListMessage,
	id: (props: ListProps) => props.agentId ?? `list:${props.label}`,
	label: (_model: ListModel, props) => props.label,
	snapshot: {
		schema: Schema.Struct({
			rows: Schema.Number,
			groupBy: Schema.NullOr(Schema.String),
			shown: Schema.Array(
				Schema.Struct({ id: Schema.String, title: Schema.String, values: Schema.Record(Schema.String, Schema.String) }),
			),
			more: Schema.Number,
			selected: Schema.Array(Schema.String),
			refused: Schema.Array(Schema.Struct({ item: Schema.String, key: Schema.String, message: Schema.String })),
			notice: Schema.NullOr(Schema.String),
		}),
		from: (model, props) => {
			const layout = layoutOf(props, model.collapsed)
			return {
				rows: layout.order.length,
				groupBy: layout.grouped?.key ?? null,
				shown: layout.order.slice(0, SNAPSHOT_ROWS).map((item) => ({
					id: item.id,
					title: item.prefix === undefined ? item.title : `${item.prefix} ${item.title}`,
					values: Object.fromEntries(
						layout.columns.map(({ property }) => [
							property.key,
							formatValue(property, shownValue(model, props, item, property.key), props.locale),
						]),
					),
				})),
				more: Math.max(0, layout.order.length - SNAPSHOT_ROWS),
				selected: visibleSelection(model, layout).slice(0, 50),
				refused: refusals(model.pending, props.items, props.outcomes).map(({ item, key, message }) => ({
					item,
					key,
					message,
				})),
				notice: props.notice ?? null,
			}
		},
	},
	// every row, for page_query, which pages them
	choices: (_model, props) =>
		props.items.map((i) => ({ value: i.id, label: i.prefix === undefined ? i.title : `${i.prefix} ${i.title}` })),
	actions: {
		CommittedEdit: {
			description:
				"Set one property of one row. value: an option value (see the property's choices), a list of them, text, a number, an ISO date, true/false, or null to clear",
			check: (_model, props, message: { readonly item: string; readonly key: string; readonly value: Value }) => {
				const item = props.items.find((i) => i.id === message.item)
				if (item === undefined) return `There's no row ${message.item}.`
				const locked = lockedReason(props, item, message.key)
				if (locked !== undefined) return locked
				return invalidValue(propertyOf(props, message.key)!, message.value)
			},
			// done once the app accepted, refused, or its value came back
			settled: (model, props, message: { readonly item: string; readonly key: string }) =>
				shownEdit(
					model.pending,
					props.outcomes,
					props.items.find((i) => i.id === message.item),
					message.key,
				)._tag !== "Pending",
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
			description: "Run one of the list's actions on the selected rows; destructive ones name the selection as the target",
			enabled: (model, props) => model.selected.length > 0 && (props.actions ?? []).length > 0,
			check: (_model, props, message: { readonly action: string }) =>
				(props.actions ?? []).some((a) => a.id === message.action)
					? undefined
					: `${message.action} isn't one of this list's actions.`,
			// one message for every action: destructive ones are consequential, and target the selection
			consequential: (_model, props, message: { readonly action: string }) =>
				(props.actions ?? []).find((a) => a.id === message.action)?.consequential === true,
			confirmationTitle: (_model, props, message: { readonly action: string }) =>
				props.actions?.find((action) => action.id === message.action)?.label,
			targetOf: (model, props) => ({ selected: visibleSelection(model, layoutOf(props, model.collapsed)) }),
		},
		ActivatedRow: {
			description: "Open a row, as Enter on it does",
			check: (_model, props, message: { readonly item: string }) =>
				props.items.some((i) => i.id === message.item) ? undefined : `There's no row ${message.item}.`,
		},
		ToggledGroup: {
			description: "Collapse or expand a group by its value",
			enabled: (_model, props) => props.groupBy !== null && props.groupBy !== undefined,
		},
		MovedRow: {
			description: "Move a row before another (or to the end with before: null)",
			enabled: (_model, props) => props.reorderable === true,
			check: (_model, props, message: { readonly item: string; readonly before: string | null }) =>
				props.items.some((i) => i.id === message.item) &&
				(message.before === null || props.items.some((i) => i.id === message.before))
					? undefined
					: "Name rows that are in the list.",
		},
	},
})

// --- the component -----------------------------------------------------------------------------------------

const menuEnter = stylex.keyframes({ from: { opacity: 0, transform: "translateY(-4px) scale(0.98)" } })

const styles = stylex.create({
	root: {
		display: "flex",
		flexDirection: "column",
		height: "100%",
		minHeight: 0,
		color: color.fg,
		fontSize: font.base,
	},
	bar: {
		display: "flex",
		alignItems: "center",
		flexWrap: "wrap",
		gap: space.sm,
		minHeight: 36,
		paddingInline: space.xl,
		paddingBlock: space.xs,
		borderBottomWidth: 1,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
		fontSize: font.sm,
		color: color.muted,
	},
	barCount: { fontWeight: 500, color: color.fg, marginInlineEnd: space.sm },
	notice: { color: color.danger, fontSize: font.sm },
	body: { display: "flex", flexDirection: "column", flexGrow: 1, minHeight: 0 },
	viewport: {
		flexGrow: 1,
		minHeight: 0,
		overflowY: "auto",
		position: "relative",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		outlineOffset: -2,
	},
	grid: { minWidth: "100%" },
	rows: { margin: 0, padding: 0 },
	row: {
		display: "flex",
		alignItems: "center",
		gap: space.sm,
		minHeight: 40,
		boxSizing: "border-box",
		paddingInline: space.xl,
		borderBottomWidth: 1,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
		backgroundColor: { default: "transparent", ":hover": color.hover },
		transitionProperty: "background-color",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
	},
	rowSelected: { backgroundColor: { default: color.selected, ":hover": color.selected } },
	rowAttention: {
		backgroundColor: { default: `color-mix(in srgb, ${color.warning} 4%, transparent)`, ":hover": color.hover },
	},
	rowDragging: { opacity: 0.5 },
	group: {
		display: "flex",
		alignItems: "center",
		gap: space.sm,
		height: 40,
		boxSizing: "border-box",
		paddingInline: space.xl,
		paddingTop: space.md,
		borderBottomWidth: 1,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
		backgroundColor: color.panel,
		fontSize: font.sm,
		fontWeight: 500,
		color: color.fg,
		cursor: "default",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		outlineOffset: -2,
	},
	chevron: { width: 12, color: color.faint, fontSize: font.xs, transitionProperty: "rotate", transitionDuration: motion.fast },
	chevronClosed: { rotate: "-90deg" },
	count: { color: color.faint, fontWeight: 400, fontVariantNumeric: "tabular-nums" },
	cell: {
		display: "flex",
		alignItems: "center",
		gap: space.xs,
		flexShrink: 0,
		minWidth: 0,
		height: 28,
		paddingInline: space.xs,
		borderRadius: radius.md,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		outlineOffset: -1,
		cursor: "default",
	},
	cellEditable: { backgroundColor: { default: "transparent", ":hover": color.hover } },
	cellPending: { opacity: 0.7 },
	cellRefused: { boxShadow: `inset 0 0 0 1px ${color.danger}` },
	cellCompact: { justifyContent: "center", minWidth: 24 },
	cellTrailing: { maxWidth: 220 },
	title: { flexGrow: 1, flexShrink: 1, gap: space.md, overflow: "hidden" },
	check: { margin: 0, accentColor: color.accent, flexShrink: 0 },
	prefix: { flexShrink: 0, fontSize: font.sm, fontVariantNumeric: "tabular-nums", color: color.faint, minWidth: 48 },
	titleText: {
		minWidth: 0,
		overflow: "hidden",
		textOverflow: "ellipsis",
		whiteSpace: "nowrap",
		fontWeight: 500,
		color: "inherit",
		textDecoration: { default: "none", ":hover": "underline" },
	},
	note: {
		flexShrink: 1,
		minWidth: 0,
		overflow: "hidden",
		textOverflow: "ellipsis",
		whiteSpace: "nowrap",
		color: color.faint,
		fontSize: font.sm,
	},
	refusal: {
		display: "inline-flex",
		alignItems: "center",
		gap: space.xs,
		flexShrink: 0,
		maxWidth: 360,
		paddingInline: space.sm,
		height: 20,
		borderRadius: radius.full,
		backgroundColor: `color-mix(in srgb, ${color.danger} 12%, transparent)`,
		color: color.danger,
		fontSize: font.xs,
	},
	refusalText: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	dismiss: {
		borderWidth: 0,
		padding: 0,
		backgroundColor: "transparent",
		color: "inherit",
		cursor: "pointer",
		fontSize: font.sm,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	trigger: {
		display: "flex",
		alignItems: "center",
		gap: space.xs,
		height: "100%",
		minWidth: 0,
		padding: 0,
		borderWidth: 0,
		backgroundColor: "transparent",
		color: "inherit",
		font: "inherit",
		outline: { default: "none", ":focus": "2px solid transparent" },
	},
	input: {
		boxSizing: "border-box",
		width: 160,
		height: 28,
		paddingInline: space.sm,
		borderRadius: radius.md,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.fg,
		boxShadow: `0 0 0 3px color-mix(in srgb, ${color.fg} 8%, transparent)`,
		backgroundColor: color.panel,
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.sm,
		outline: { default: "none", ":focus": "2px solid transparent" },
	},
	form: { display: "contents" },
	display: { display: "contents" },
	indent: { flexShrink: 0 },
	depth1: { width: 16 },
	depth2: { width: 32 },
	depth3: { width: 48 },
	handle: { cursor: "grab", color: color.faint, fontSize: font.sm, userSelect: "none" },
	skeleton: {
		height: 12,
		marginBlock: 12,
		marginInline: space.xl,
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

const depthStyles = [null, styles.depth1, styles.depth2, styles.depth3]

export const List = Html.component({
	name: "List",
	props: ListProps,
	model: ListModel,
	message: ListMessage,
	events: ListEvents,
	restore: (model) => ({
		...model,
		nonce: makeRequestNonce(),
		editing: null,
		draft: "",
		query: "",
		scroll: null,
		dragging: null,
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
		collapsed: [],
		scroll: null,
		dragging: null,
	}),
	subscriptions: ($) => [ListAgent($)],
	update: ($, message) => {
		const props = $.props
		const model = $.model
		const layout = layoutOf(props, model.collapsed)
		const pending = prunePending(model.pending, props.items, props.outcomes, model.dismissed)

		/** sends one cell's new value, unless it's what the cell already shows */
		const commit = (itemId: string, key: string, value: Value, closeTo: "cell" | "none" = "cell") => {
			const item = layout.byId.get(itemId)
			const property = propertyOf(props, key)
			const closed = { editing: null, draft: "", query: "" }
			if (item === undefined || property === undefined || lockedReason(props, item, key) !== undefined) {
				return $.evolve(closed)
			}
			if (invalidValue(property, value) !== undefined || sameValue(shownValue(model, props, item, key), value)) {
				const step = $.evolve(closed)
				return closeTo === "cell" && model.editing !== null ? step.run(focusCell(itemId, key)) : step
			}
			const request = `${model.nonce}.${model.seq}`
			const step = $.evolve({
				...closed,
				seq: model.seq + 1,
				pending: [...pending, { request, item: itemId, key, value }],
			}).emit(ListEvents.RequestedEdit({ request, item: itemId, key, value }))
			return closeTo === "cell" && model.editing !== null ? step.run(focusCell(itemId, key)) : step
		}

		/** starts editing a cell, or toggles a checkbox */
		const edit = (itemId: string, key: string) => {
			const item = layout.byId.get(itemId)
			const property = propertyOf(props, key)
			if (item === undefined || property === undefined || lockedReason(props, item, key) !== undefined) {
				return $.evolve({ focus: { item: itemId, key } })
			}
			if (property.kind === "checkbox") return commit(itemId, key, shownValue(model, props, item, key) !== true, "none")
			if (menuKind(property)) {
				return $.evolve({ focus: { item: itemId, key }, editing: { item: itemId, key }, query: "" })
			}
			return $.evolve({
				focus: { item: itemId, key },
				editing: { item: itemId, key },
				draft: inputText(shownValue(model, props, item, key)),
			}).run(HtmlCommand.focus(Editor, silent))
		}

		const changeSelection = (selected: ReadonlyArray<string>, anchor: string | null) => {
			const next = [...new Set(selected)]
			const step = $.evolve({ selected: next, anchor, pending })
			return sameValue(next, model.selected) ? step : step.emit(ListEvents.Selected({ items: next }))
		}

		const toggleOne = (itemId: string, shift: boolean) => {
			if (props.selectable === false || !layout.byId.has(itemId)) return $.model
			if (shift && model.anchor !== null) {
				const span = range(layout, model.anchor, itemId)
				return changeSelection([...model.selected, ...span], model.anchor)
			}
			return model.selected.includes(itemId)
				? changeSelection(
						model.selected.filter((id) => id !== itemId),
						itemId,
					)
				: changeSelection([...model.selected, itemId], itemId)
		}

		/** moves focus to an entry (and cell), scrolling it into view first */
		const moveTo = (index: number, key: string, extend: boolean) => {
			const target = layout.entries[Math.max(0, Math.min(layout.entries.length - 1, index))]
			if (target === undefined) return $.model
			const itemId = target._tag === "Row" ? target.item.id : groupKey(target.group.value)
			const cellKey = target._tag === "Row" ? key : TITLE
			const scroll = {
				target: { _tag: "Key" as const, key: layout.keys[layout.entries.indexOf(target)]! },
				align: "nearest" as const,
				id: model.seq,
			}
			const step = $.evolve({ focus: { item: itemId, key: cellKey }, scroll, seq: model.seq + 1 })
			if (extend && target._tag === "Row" && props.selectable !== false) {
				const span = range(layout, model.anchor ?? model.focus?.item ?? itemId, itemId)
				const next = [...new Set([...model.selected, ...span])]
				return step
					.evolve({ selected: next, anchor: model.anchor ?? model.focus?.item ?? itemId })
					.emit(ListEvents.Selected({ items: next }))
					.run(focusCell(itemId, cellKey))
			}
			return step.run(focusCell(itemId, cellKey))
		}

		const reorder = (itemId: string, before: string | null) => {
			if (props.reorderable !== true || itemId === before) return $.evolve({ dragging: null })
			return $.evolve({ dragging: null }).emit(ListEvents.RequestedReorder({ item: itemId, before }))
		}

		return ListMessage.match(message, {
			FocusedCell: ({ item, key }) =>
				model.focus?.item === item && model.focus.key === key ? $.model : $.evolve({ focus: { item, key } }),
			ClickedCell: ({ item, key }) => (key === TITLE ? $.evolve({ focus: { item, key } }) : edit(item, key)),
			PressedKey: ({ key, shift, alt, mod }) => {
				const focus = effectiveFocus(layout, model.focus)
				if (focus === null) return $.model
				const index = layout.at.get(focus.item)!
				const entry = layout.entries[index]!
				const col = Math.max(0, layout.cells.indexOf(focus.key))
				const onGroup = entry._tag === "Group"
				switch (key) {
					case "ArrowDown":
					case "ArrowUp": {
						const delta = key === "ArrowDown" ? 1 : -1
						if (alt && entry._tag === "Row") {
							// move the row past its neighbour, within the list's own order
							const ids = layout.order.map((i) => i.id)
							const at = ids.indexOf(entry.item.id)
							const before = delta === 1 ? (ids[at + 2] ?? null) : (ids[at - 1] ?? undefined)
							return before === undefined ? $.model : reorder(entry.item.id, before)
						}
						return moveTo(index + delta, focus.key, shift)
					}
					case "PageDown":
					case "PageUp":
						return moveTo(index + (key === "PageDown" ? 10 : -10), focus.key, shift)
					case "Home":
					case "End":
						if (mod || onGroup) return moveTo(key === "Home" ? 0 : layout.entries.length - 1, focus.key, shift)
						return moveTo(index, key === "Home" ? layout.cells[0]! : layout.cells.at(-1)!, false)
					case "ArrowLeft":
					case "ArrowRight": {
						if (onGroup) {
							const closed = entry.collapsed
							return (key === "ArrowLeft") === closed
								? $.model
								: $.evolve({
										collapsed: closed
											? model.collapsed.filter((g) => g !== entry.group.value)
											: [...model.collapsed, entry.group.value],
									})
						}
						const next = layout.cells[col + (key === "ArrowRight" ? 1 : -1)]
						return next === undefined ? $.model : moveTo(index, next, false)
					}
					case "Enter":
					case "F2":
						if (onGroup) {
							return $.evolve({
								collapsed: entry.collapsed
									? model.collapsed.filter((g) => g !== entry.group.value)
									: [...model.collapsed, entry.group.value],
							})
						}
						if (focus.key === TITLE) {
							return key === "Enter" ? $.emit(ListEvents.RequestedOpen({ item: entry.item.id })) : $.model
						}
						return edit(entry.item.id, focus.key)
					case " ":
					case "x": {
						if (onGroup) return $.model
						const property = propertyOf(props, focus.key)
						if (key === " " && property?.kind === "checkbox") return edit(entry.item.id, focus.key)
						return toggleOne(entry.item.id, shift)
					}
					case "a":
						return mod && props.selectable !== false
							? changeSelection(
									layout.order.map((i) => i.id),
									model.anchor,
								)
							: $.model
					case "Escape":
						return model.selected.length > 0 ? changeSelection([], null) : $.model
					default:
						return $.model
				}
			},
			ClickedSelect: ({ item, shift }) => toggleOne(item, shift),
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
					: $.emit(ListEvents.RequestedAction({ action, items }))
			},
			ToggledGroup: ({ group }) =>
				$.evolve({
					collapsed: model.collapsed.includes(group)
						? model.collapsed.filter((g) => g !== group)
						: [...model.collapsed, group],
				}),
			ActivatedRow: ({ item }) => (layout.byId.has(item) ? $.emit(ListEvents.RequestedOpen({ item })) : $.model),
			CommittedEdit: ({ item, key, value }) => commit(item, key, value, "none"),
			UpdatedDraft: ({ text }) => $.evolve({ draft: text }),
			SubmittedDraft: () => {
				if (model.editing === null) return $.model
				const property = propertyOf(props, model.editing.key)
				return property === undefined
					? $.evolve({ editing: null })
					: commit(model.editing.item, model.editing.key, parseInput(property, model.draft))
			},
			PressedEditorEscape: () =>
				model.editing === null
					? $.model
					: $.evolve({ editing: null, draft: "", query: "" }).run(focusCell(model.editing.item, model.editing.key)),
			BlurredEditor: () => {
				if (model.editing === null) return $.model
				const property = propertyOf(props, model.editing.key)
				return property === undefined || menuKind(property)
					? $.model
					: commit(model.editing.item, model.editing.key, parseInput(property, model.draft), "none")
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
					// keep the menu open for more choices
					const step = commit(itemId, key, next, "none")
					return step.evolve({ editing: model.editing })
				}
				return commit(itemId, key, value === NONE ? null : value)
			},
			RequestedEditorQuery: ({ query }) => $.evolve({ query }),
			ClickedDismissRefusal: ({ request }) =>
				$.evolve({
					dismissed: [...model.dismissed.slice(-49), request],
					pending: pending.filter((e) => e.request !== request),
				}),
			ClickedCreate: () => $.emit(ListEvents.RequestedCreate()),
			MovedRow: ({ item, before }) => reorder(item, before),
			StartedDrag: ({ item }) => $.evolve({ dragging: item }),
			EndedDrag: () => $.evolve({ dragging: null }),
			DroppedRow: ({ item, on, below }) => {
				if (item === on) return $.evolve({ dragging: null })
				const ids = layout.order.map((i) => i.id).filter((id) => id !== item)
				const at = ids.indexOf(on)
				return reorder(item, below ? (ids[at + 1] ?? null) : on)
			},
			CompletedFocus: ({ found, item, key, retry }) =>
				// a jump far down renders its row a frame later: try again once it's painted
				found || retry >= 3
					? $.model
					: $.run(HtmlCommand.waitForPaint(() => ListMessage.CompletedWaitForPaint({ item, key, retry: retry + 1 }))),
			CompletedWaitForPaint: ({ item, key, retry }) => $.run(focusCell(item, key, retry)),
		})
	},
	view: (h, model) => {
		const props = h.props
		const layout = layoutOf(props, model.collapsed)
		const selectable = props.selectable !== false
		const editorTriggerId = h.id("editor")
		const selected = new Set(visibleSelection(model, layout))
		const refused = refusals(model.pending, props.items, props.outcomes).filter(
			(r) => !model.dismissed.includes(r.request),
		)
		const focusItem = effectiveFocus(layout, model.focus)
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
								.on("click", ListMessage.ClickedAction({ action: a.id }))
								.children(a.label),
						),
						h.button
							.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })) })
							.on("click", ListMessage.ClickedClearSelection())
							.children("Clear"),
						props.notice !== null &&
							props.notice !== undefined &&
							h.span.attrs({ role: "status", ...sx(styles.notice) }).children(props.notice),
					)
				: props.notice !== null && props.notice !== undefined
					? h.div
							.attrs(sx(styles.bar))
							.children(h.span.attrs({ role: "status", ...sx(styles.notice) }).children(props.notice))
					: null

		const live = h.div
			.attrs({ "aria-live": "polite", ...sx(styles.live) })
			.children(refused.length === 0 ? "" : `${refused.at(-1)!.message}`)

		if (props.loading === true) {
			return h.div
				.attrs({ "aria-busy": "true", "aria-label": props.label, ...sx(styles.root) })
				.children(...[0, 1, 2, 3, 4].map((i) => h.div.key(String(i)).attrs(sx(styles.skeleton))))
		}

		if (props.items.length === 0) {
			const title = props.empty?.title ?? "Nothing here"
			const emptyState = props.empty?.hint === undefined ? { title } : { title, hint: props.empty.hint }
			return h.div.attrs(sx(styles.root)).children(
				actionBar,
				EmptyState(h, emptyState),
				props.empty?.create !== undefined &&
					h.div.attrs(sx(styles.bar)).children(
						h.button
							.attrs({ type: "button", ...sx(...buttonStyle({ tone: "primary", size: "sm" })) })
							.on("click", ListMessage.ClickedCreate())
							.children(props.empty.create),
					),
			)
		}

		const root = h.div.attrs({ "data-uicontext-collection": "", ...sx(styles.root) }).onMount(RestoreCollectionFocus())
		return root.children(
			actionBar,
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
					sideOffset: 4,
				},
				onEmit: {
					RequestedOpen: () => undefined,
					RequestedClose: () => ListMessage.RequestedCloseEditor(),
					RequestedQuery: ({ query }) => ListMessage.RequestedEditorQuery({ query }),
					Picked: ({ value, checked }) => ListMessage.PickedEditorOption({ value, checked }),
					Highlighted: () => undefined,
					Settled: () => undefined,
				},
				view: (menu) => {
					const cellView = (item: Item, key: string, compact: boolean, trailing: boolean) => {
						const property = propertyOf(props, key)!
						const shown = shownEdit(model.pending, props.outcomes, item, key)
						const value = shown._tag === "Pending" ? shown.value : (item.values[key] ?? null)
						const locked = lockedReason(props, item, key)
						const isFocus = focusItem?.item === item.id && focusItem.key === key
						const editing = model.editing?.item === item.id && model.editing.key === key
						const state = item.cells?.[key]
						const display = h.span
							.attrs(sx(styles.display))
							.children(ValueView(h, { property, value, compact, locale: props.locale }), CellMarks(h, state))
						const name = `${property.label}: ${formatValue(property, value, props.locale) || "empty"}`
						const content =
							editing && menuOpen
								? menu
										.trigger({ element: h.button.attr("id", editorTriggerId) })
										.attrs({ "aria-label": name, ...sx(styles.trigger) })
										.children(display)
								: editing
									? h.form
											.attrs(sx(styles.form))
											.on("submit", ListMessage.SubmittedDraft())
											.children(
												h.input
													.ref(Editor)
													.attrs({
														type:
															property.kind === "number"
																? "number"
																: property.kind === "date"
																	? "date"
																	: property.kind === "url"
																		? "url"
																		: "text",
														"aria-label": property.label,
														...sx(styles.input),
													})
													.value(model.draft)
													.on("input", ({ value }) => ListMessage.UpdatedDraft({ text: value }))
													.on(
														"keydown",
														({ key }) => (key === "Escape" ? ListMessage.PressedEditorEscape() : undefined),
														{
															preventDefault: true,
														},
													)
													.on("blur", ListMessage.BlurredEditor()),
											)
									: property.kind === "checkbox"
										? h.input
												.attrs({
													type: "checkbox",
													tabindex: "-1",
													"aria-label": property.label,
													disabled: locked === undefined ? undefined : "",
													...sx(styles.check),
												})
												.checked(value === true)
												.on("click", ListMessage.ClickedCell({ item: item.id, key }))
										: display
						return h.div
							.key(key)
							.ref(cellRef(item.id, key))
							.attrs({
								role: "gridcell",
								tabindex: isFocus ? "0" : "-1",
								"aria-label": compact ? name : undefined,
								"aria-readonly": locked === undefined ? undefined : "true",
								"aria-busy": shown._tag === "Pending" ? "true" : undefined,
								title: locked ?? (shown._tag === "Refused" ? shown.message : (state?.note ?? undefined)),
								...sx(
									styles.cell,
									locked === undefined && styles.cellEditable,
									compact && styles.cellCompact,
									trailing && styles.cellTrailing,
									shown._tag === "Pending" && styles.cellPending,
									shown._tag === "Refused" && styles.cellRefused,
								),
							})
							.on("focusin", ListMessage.FocusedCell({ item: item.id, key }))
							.on("click", ListMessage.ClickedCell({ item: item.id, key }))
							.children(content)
					}

					const rowView = (entry: Extract<Entry, { _tag: "Row" }>, element: ReturnType<typeof rowElement>) => {
						const { item } = entry
						const isSelected = selected.has(item.id)
						const rowRefusals = refused.filter((r) => r.item === item.id)
						const titleFocus = focusItem?.item === item.id && focusItem.key === TITLE
						const starts = layout.columns.filter((c) => c.column.at === "start")
						const ends = layout.columns.filter((c) => c.column.at !== "start")
						const title = h.div
							.key(TITLE)
							.ref(cellRef(item.id, TITLE))
							.attrs({ role: "gridcell", tabindex: titleFocus ? "0" : "-1", ...sx(styles.cell, styles.title) })
							.on("focusin", ListMessage.FocusedCell({ item: item.id, key: TITLE }))
							.on("click", ListMessage.ClickedCell({ item: item.id, key: TITLE }))
							.children(
								(item.depth ?? 0) > 0 &&
									h.span.attrs({
										"aria-hidden": "true",
										...sx(styles.indent, depthStyles[Math.min(3, item.depth ?? 0)]),
									}),
								props.reorderable === true &&
									h.span.attrs({ "aria-hidden": "true", ...sx(styles.handle) }).children("⋮⋮"),
								selectable &&
									h.input
										.attrs({
											type: "checkbox",
											tabindex: "-1",
											"aria-label": `Select ${item.title}`,
											...sx(styles.check),
										})
										.checked(isSelected)
										.on("click", ({ shift }) => ListMessage.ClickedSelect({ item: item.id, shift })),
								item.prefix !== undefined && h.span.attrs(sx(styles.prefix)).children(item.prefix),
								item.href === undefined
									? h.span.attrs(sx(styles.titleText)).children(item.title)
									: h.a.attrs({ href: item.href, tabindex: "-1", ...sx(styles.titleText) }).children(item.title),
								item.busy !== undefined && BusyMark(h, item.busy),
								item.note !== undefined && h.span.attrs(sx(styles.note)).children(item.note),
								...rowRefusals.map((r) =>
									h.span
										.key(r.request)
										.attrs(sx(styles.refusal))
										.children(
											h.span
												.attrs(sx(styles.refusalText))
												.children(`${propertyOf(props, r.key)?.label ?? r.key}: ${r.message}`),
											h.button
												.attrs({ type: "button", tabindex: "-1", "aria-label": "Dismiss", ...sx(styles.dismiss) })
												.on("click", ListMessage.ClickedDismissRefusal({ request: r.request }))
												.children("×"),
										),
								),
							)
						const row = element
							.attrs({
								role: "row",
								"aria-selected": selectable ? String(isSelected) : undefined,
								"aria-level": layout.grouped === undefined ? undefined : String(2 + (item.depth ?? 0)),
								"aria-disabled": item.locked === undefined ? undefined : "true",
								...sx(
									styles.row,
									isSelected && styles.rowSelected,
									item.attention === true && !isSelected && styles.rowAttention,
									model.dragging === item.id && styles.rowDragging,
								),
							})
							.children(
								...starts.map((c) => cellView(item, c.property.key, c.column.compact === true, false)),
								title,
								...ends.map((c) => cellView(item, c.property.key, c.column.compact === true, true)),
							)
						return props.reorderable === true
							? row
									.draggable({ [DRAG_TYPE]: item.id })
									.on("dragstart", ListMessage.StartedDrag({ item: item.id }))
									.on("dragend", ListMessage.EndedDrag())
									.dropTarget({ accepts: [DRAG_TYPE], dropEffect: "move" })
									.on("drop", ({ data, y, height }) =>
										data[DRAG_TYPE] === undefined
											? undefined
											: ListMessage.DroppedRow({ item: data[DRAG_TYPE], on: item.id, below: y > height / 2 }),
									)
							: row
					}

					const groupView = (entry: Extract<Entry, { _tag: "Group" }>, element: ReturnType<typeof rowElement>) => {
						const id = groupKey(entry.group.value)
						const isFocus = focusItem?.item === id
						return element
							.attrs({ role: "row", "aria-level": "1", "aria-expanded": String(!entry.collapsed) })
							.children(
								h.div
									.ref(cellRef(id, TITLE))
									.attrs({ role: "gridcell", tabindex: isFocus ? "0" : "-1", ...sx(styles.group) })
									.on("focusin", ListMessage.FocusedCell({ item: id, key: TITLE }))
									.on("click", ListMessage.ToggledGroup({ group: entry.group.value }))
									.children(
										h.span
											.attrs({ "aria-hidden": "true", ...sx(styles.chevron, entry.collapsed && styles.chevronClosed) })
											.children("▾"),
										entry.group.glyph !== undefined && GlyphView(h, entry.group.glyph),
										entry.group.label,
										h.span.attrs(sx(styles.count)).children(String(entry.group.items.length)),
									),
							)
					}

					const rowElement = (key: string) => h.div.key(key)
					const sized = { keys: layout.keys, itemSize: props.rowHeight ?? 36, initialCount: 40, overscan: 6 }
					const virtualProps = model.scroll === null ? sized : { ...sized, scrollTo: model.scroll }
					return h.div.attrs(sx(styles.body)).children(
						VirtualList(h, {
							props: virtualProps,
							onEmit: { Scrolled: () => undefined },
							view: (virtualList) =>
								virtualList
									.viewport(h.div)
									.attrs(sx(styles.viewport))
									.children(
										virtualList
											.table(h.div)
											.attrs({
												role: "treegrid",
												"aria-label": props.label,
												"aria-multiselectable": selectable ? "true" : undefined,
												...sx(styles.grid),
											})
											.on(
												"keydown",
												({ key, shift, alt, ctrl, meta, editable }) =>
													!editable && HANDLED.has(key)
														? ListMessage.PressedKey({ key, shift, alt, mod: ctrl || meta })
														: undefined,
												{ preventDefault: true },
											)
											.children(
												virtualList
													.list(h.div)
													.attrs({ role: "rowgroup", ...sx(styles.rows) })
													.children(
														...virtualList.items.map((index) => {
															const entry = layout.entries[index]!
															const element = virtualList.item({
																element: rowElement(layout.keys[index]!).attr("role", "row"),
																index,
															})
															return entry._tag === "Group" ? groupView(entry, element) : rowView(entry, element)
														}),
													),
											),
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
						}),
					)
				},
			}),
		)
	},
})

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
	"x",
	"a",
	"Escape",
])
