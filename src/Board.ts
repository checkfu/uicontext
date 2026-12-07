import { Component, Mount, UiSchema } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import { Menu, VirtualList, VirtualListScrollTo } from "effect/ui/kit"
import * as stylex from "@stylexjs/stylex"
import { Effect, Schema, Stream } from "effect"
import * as Agent from "./agent/Agent.ts"
import { buttonStyle } from "./Button.ts"
import { Outcome } from "./domain/Outcome.ts"
import {
	FieldShortcut,
	Item,
	Property,
	RecordViewEvents,
	Value,
	ViewInput,
	viewOf,
	visibleFields,
} from "./domain/Record.ts"
import { GlyphView } from "./Glyph.ts"
import { sx } from "./Sx.ts"
import { formatNumber } from "./domain/Format.ts"
import { motionStyles } from "./Motion.ts"
import { ToastProvider } from "./Toast.ts"
import { boardCard, boardVars } from "./board.stylex.ts"
import { slot } from "./Slot.ts"
import { color, corner, density, elevation, font, motion, space, stroke } from "./tokens.stylex.ts"
import { CellHint, cellHintHost, cellHintId } from "./CellHint.ts"
import { filterItems } from "./Filter.ts"
import { Peek } from "./Peek.ts"
import {
	BusyMark,
	CellMarks,
	choicesOf,
	Edit,
	editorOf,
	formatValue,
	type Group,
	groupItems,
	groupValue,
	invalidValue,
	isEmpty,
	ItemAction,
	picksMany,
	prunePending,
	readValue,
	refusals,
	sameValue,
	shownEdit,
	sortItems,
	ValueView,
} from "./Property.ts"
import {
	collectionIntent,
	collectionKeys,
	recordName,
	RefusalToasts,
	refusalToasts,
	shortcutTargets,
	untoasted,
	usableShortcuts,
} from "./RecordKeys.ts"
import { choiceItems, pickedValue } from "./Detail.ts"
import { makeRequestNonce } from "./RequestNonce.ts"
import { direction, inlineKey } from "./Direction.ts"
import { only } from "./Emit.ts"
import { countLabel, labels, localeOf, localeSource, withLocale } from "./Locale.ts"
import { boardLabels } from "./locale/en/board.ts"

const { t } = labels(boardLabels)

// Board: records in columns by one field (`view.groupBy`), a card per record. Dragging a card to
// another column is an edit of that field, sent as a request: the card lands in its new column at
// once, and a refusal sends it back, says why on the card and posts a Toast. Each column scrolls on
// its own and renders only the cards near its visible part. `view.filter` and `view.sort` choose
// and order the cards; `view.hidden` keeps fields off them.
//
// The keyboard does everything the pointer does:
//
//   j / ArrowDown, k / ArrowUp   next or previous card in the column (Shift+j/k extends the selection)
//   ArrowLeft / ArrowRight       the nearest card in the next column with cards
//   Home / End                   first or last card in the column
//   x                            select or unselect the focused card; Mod+A selects every card
//   Space                        peek at the focused card (j/k step through cards, Escape returns here)
//   Enter                        open the card
//   a shortcut key (s, p, a…)    that field's picker on the focused card; a pick applies to the
//                                selection when the focused card is in it, one request per card
//   Mod+ArrowLeft / Right        move the card to the next column
//   Alt+ArrowUp / Down           reorder it in its column (with `reorderable`)
//   Escape                       clear the selection

/** A field shown on each card: after the title, or in the card's top corner (an avatar). */
export const BoardCardProperty = Schema.Struct({
	key: Schema.String,
	at: Schema.optional(Schema.Literals(["corner", "footer"])),
	/** only the value's glyph */
	iconOnly: Schema.optional(Schema.Boolean),
})
export type BoardCardProperty = typeof BoardCardProperty.Type

export const BoardProps = Schema.Struct({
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
	/** columns to leave out, by value: "canceled" */
	hiddenColumns: Schema.optional(Schema.Array(Schema.String)),
	/** a "+" on each column header, emitting `RequestedCreate` with the column's value */
	create: Schema.optional(Schema.String),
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

const DropAt = Schema.Struct({ group: Schema.String, before: Schema.NullOr(Schema.String) })

export const BoardModel = Schema.Struct({
	nonce: Schema.String,
	seq: Schema.Number,
	focus: Schema.NullOr(Schema.String),
	selected: Schema.Array(Schema.String),
	anchor: Schema.NullOr(Schema.String),
	pending: Schema.Array(Edit),
	dismissed: Schema.Array(Schema.String),
	/** refused requests already posted as toasts */
	toasted: Schema.Array(Schema.String),
	/** where cards moved here sit until the app's order shows them there */
	placed: Schema.Array(Schema.Struct({ item: Schema.String, before: Schema.NullOr(Schema.String) })),
	dragging: Schema.NullOr(Schema.String),
	over: Schema.NullOr(DropAt),
	scroll: Schema.NullOr(Schema.Struct({ group: Schema.String, to: VirtualListScrollTo })),
	/** a sentence for screen readers about the last move */
	said: Schema.String,
	/** a card the keyboard moved: focus goes back to it if a refusal sends it to its old column */
	following: Schema.NullOr(Schema.String),
	/** the record in the peek, or null when it's closed */
	peek: Schema.NullOr(Schema.String),
	/** a shortcut's picker: the field, on the focused card */
	picking: Schema.NullOr(Schema.Struct({ item: Schema.String, key: Schema.String })),
	query: Schema.String,
	/** the columns folded to a narrow strip, by value */
	collapsed: Schema.Array(Schema.String),
	/** the column whose quick-add field is open, and what's typed in it */
	adding: Schema.NullOr(Schema.String),
	draft: Schema.String,
})
export type BoardModel = typeof BoardModel.Type

export const BoardMessage = UiSchema.TaggedEnum({
	FocusedCard: { item: Schema.String },
	PressedKey: { key: Schema.String, shift: Schema.Boolean, alt: Schema.Boolean, mod: Schema.Boolean },
	ClickedCard: { item: Schema.String, shift: Schema.Boolean, mod: Schema.Boolean },
	ClickedPeek: { item: Schema.String },
	ActivatedCard: { item: Schema.String },
	MovedCard: { item: Schema.String, to: Schema.String, before: Schema.optional(Schema.NullOr(Schema.String)) },
	CommittedEdit: { item: Schema.String, key: Schema.String, value: Value },
	RequestedSelection: { items: Schema.Array(Schema.String) },
	ClickedClearSelection: {},
	ClickedAction: { action: Schema.String },
	ClickedCreate: { group: Schema.String },
	ToggledColumn: { group: Schema.String },
	UpdatedQuickAdd: { text: Schema.String },
	SubmittedQuickAdd: {},
	PressedQuickAddKey: { key: Schema.String },
	BlurredQuickAdd: {},
	ClickedDismissRefusal: { request: Schema.String },
	StartedDrag: { item: Schema.String },
	EndedDrag: {},
	DraggedOver: { group: Schema.String, item: Schema.NullOr(Schema.String), below: Schema.Boolean },
	DroppedCard: { item: Schema.String, group: Schema.String, on: Schema.NullOr(Schema.String), below: Schema.Boolean },
	PickedShortcutMenuChoice: { value: Schema.String, checked: Schema.optional(Schema.Boolean) },
	RequestedCloseShortcutMenu: {},
	RequestedQueryShortcutMenu: { query: Schema.String },
	ClosedPeek: {},
	SteppedPeek: { by: Schema.Literals([1, -1]) },
	OpenedPeekRecord: {},
	RefusedEdits: { requests: Schema.Array(Schema.String) },
	CompletedFocus: { found: Schema.Boolean, item: Schema.String, retry: Schema.Number },
	CompletedWaitForPaint: { item: Schema.String, retry: Schema.Number },
})
export type BoardMessage = typeof BoardMessage.Type

/** The record-view events: a board never asks for a new view, so it never emits `RequestedView`. */
export const BoardEvents = UiSchema.TaggedEnum({ ...RecordViewEvents })
export type BoardEvents = typeof BoardEvents.Type

const DRAG_TYPE = "application/x-board-card"
const NONE = ":none"

// --- layout ----------------------------------------------------------------------------------------

interface Column {
	readonly group: Group
	readonly items: ReadonlyArray<Item>
}

interface Layout {
	readonly columns: ReadonlyArray<Column>
	readonly byId: ReadonlyMap<string, Item>
	/** item id to [column, row] */
	readonly at: ReadonlyMap<string, readonly [number, number]>
	/** every card, column by column: the order a peek steps through */
	readonly order: ReadonlyArray<string>
	readonly property: Property | undefined
	/** the field the columns come from */
	readonly groupBy: string
	/** the records the view's filter lets through */
	readonly count: number
}

/** The field the columns come from: the view's `groupBy`, or the first select field. */
export const boardGroupBy = (props: Pick<BoardProps, "view" | "fields">): string =>
	props.view?.groupBy ?? props.fields.find((f) => f.kind === "select")?.key ?? ""

const shownValue = (model: BoardModel, props: BoardProps, item: Item, key: string): Value => {
	const shown = shownEdit(model.pending, props.outcomes, item, key)
	return shown._tag === "Pending" ? shown.value : readValue(item, key)
}

// Record identity owns the cache. Fields and outcomes are immutable inputs; the key covers grouping, ordering and tentative placement.
const layouts = new WeakMap<
	ReadonlyArray<Item>,
	{
		readonly key: string
		readonly fields: BoardProps["fields"]
		readonly outcomes: BoardProps["outcomes"]
		readonly layout: Layout
	}
>()

const layoutOf = (model: BoardModel, props: BoardProps): Layout => {
	const view = viewOf(props.view, "board")
	const groupBy = boardGroupBy(props)
	const property = props.fields.find((p) => p.key === groupBy)
	const live = model.pending.filter((e) => e.key === groupBy)
	const cacheKey = JSON.stringify([
		view.sort,
		view.filter,
		groupBy,
		props.hiddenColumns,
		props.showEmptyGroup,
		live,
		model.placed,
		props.locale,
	])
	const cached = layouts.get(props.records)
	if (cached !== undefined && cached.key === cacheKey && cached.fields === props.fields && cached.outcomes === props.outcomes) {
		return cached.layout
	}
	const records = filterItems(props.records, view.filter, props.fields)
	// a card asked to move sits in its new column until the app answers
	const shown =
		live.length === 0
			? records
			: records.map((item) => {
					const value = shownValue(model, props, item, groupBy)
					return sameValue(value, item.values[groupBy]) ? item : { ...item, values: { ...item.values, [groupBy]: value } }
				})
	const sorted = sortItems(shown, props.fields, view.sort, props.locale)
	const groups =
		property === undefined
			? []
			: groupItems(sorted, property, { all: true, locale: props.locale }).filter(
					(g) =>
						!(props.hiddenColumns ?? []).includes(g.value) &&
						(g.value !== "" || (props.showEmptyGroup ?? property.empty !== undefined) || g.items.length > 0),
				)
	const columns = groups.map((group) => {
		let items = [...group.items]
		for (const { item, before } of model.placed) {
			const from = items.findIndex((i) => i.id === item)
			if (from < 0) continue
			const [card] = items.splice(from, 1)
			const to = before === null ? -1 : items.findIndex((i) => i.id === before)
			items = to < 0 ? [...items, card!] : [...items.slice(0, to), card!, ...items.slice(to)]
		}
		return { group, items }
	})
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
	}
	layouts.set(props.records, { key: cacheKey, fields: props.fields, outcomes: props.outcomes, layout })
	return layout
}

/** Why a card's field can't change here, or undefined when it can. */
const lockedReason = (props: BoardProps, item: Item, key: string): string | undefined => {
	if (props.readOnly !== undefined) return props.readOnly
	const property = props.fields.find((p) => p.key === key)
	if (property === undefined) return `There's no field ${key}.`
	return item.locked ?? property.readOnly ?? item.cells?.[key]?.locked
}

/** The sum of a number field over a column's cards; values that aren't numbers count as nothing. */
const sumOf = (items: ReadonlyArray<Item>, key: string) =>
	items.reduce((sum, item) => sum + (typeof item.values[key] === "number" ? (item.values[key] as number) : 0), 0)

/** A column's total in short form, "$1.2M" or "48K", so it fits beside the column's name. */
const shortTotal = (field: Property, value: number, locale: string | undefined) => {
	const currency = field.format?.style === "currency" ? field.format.currency ?? "USD" : undefined
	try {
		return new Intl.NumberFormat(locale, { notation: "compact", maximumFractionDigits: 1, ...(currency === undefined ? {} : { style: "currency", currency }) }).format(value)
	} catch {
		return formatValue(field, value, locale)
	}
}

const visibleSelection = (model: BoardModel, layout: Layout) => model.selected.filter((id) => layout.byId.has(id))

/** The shortcuts this board answers: fields a person can change with a picker or a toggle. */
const boardShortcuts = (props: BoardProps) =>
	usableShortcuts(props.shortcuts, props.fields).filter((s) => {
		const field = props.fields.find((f) => f.key === s.field)
		return field !== undefined && (editorOf(field) === "menu" || editorOf(field) === "toggle")
	})

/**
 * The choices a field's picker offers for the focused card's value. Clearing it ("No priority")
 * comes last, and only for a field that names its empty value: a status always has one.
 */
const pickerItems = (field: Property, value: Value) => {
	const items = choiceItems(field, value, NONE)
	const choices = items.filter((i) => i.value !== NONE)
	return field.empty === undefined ? choices : [...choices, ...items.filter((i) => i.value === NONE)]
}

// --- commands ----------------------------------------------------------------------------------------

const Card = Html.ref("Board.card", "div")
const QuickAdd = Html.ref("Board.quickAdd", "input")

const follow = (node: HTMLElement, want: boolean) => {
	if (!want) return
	const active = node.ownerDocument.activeElement
	// only while the person is on the board: focus that went elsewhere stays there
	if (
		active === null ||
		active === node.ownerDocument.body ||
		node.closest("[data-board]")?.contains(active) === true
	) {
		// the column scrolls to it through its list (FocusedCard), which outlasts the list's own anchoring
		node.focus({ preventScroll: true })
	}
}

/** Focuses the card being followed when it mounts in its column again (after a refused move). */
const FollowFocus = Mount.make(
	"Board.FollowFocus",
	{ args: { want: Schema.Boolean } },
	(node: HTMLElement, { want }, changes) =>
		Effect.sync(() => follow(node, want)).pipe(
			Effect.andThen(Stream.runForEach(changes, (next) => Effect.sync(() => follow(node, next.want)))),
			Effect.as(Component.noop),
		),
)

const focusCard = (item: string, retry = 0) =>
	HtmlCommand.focus(Card.at(item), ({ found }) => BoardMessage.CompletedFocus({ found, item, retry }))

// --- the agent contract ----------------------------------------------------------------------------

const SNAPSHOT_CARDS = 8

const BoardAgent = Agent.contract({
	component: "Board",
	message: BoardMessage,
	id: (props: BoardProps) => props.agentId ?? `board:${props.label}`,
	label: (_model: BoardModel, props) => props.label,
	snapshot: {
		schema: Schema.Struct({
			groupBy: Schema.String,
			/** the records the view shows, after its filter */
			records: Schema.Number,
			columns: Schema.Array(
				Schema.Struct({
					value: Schema.String,
					label: Schema.String,
					count: Schema.Number,
					cards: Schema.Array(Schema.Struct({ id: Schema.String, title: Schema.String })),
					more: Schema.Number,
				}),
			),
			selected: Schema.Array(Schema.String),
			peek: Schema.NullOr(Schema.String),
			refused: Schema.Array(Schema.Struct({ item: Schema.String, key: Schema.String, message: Schema.String })),
			notice: Schema.NullOr(Schema.String),
			readOnly: Schema.NullOr(Schema.String),
		}),
		from: (model, props) => {
			const layout = layoutOf(model, props)
			return {
				groupBy: layout.groupBy,
				records: layout.count,
				columns: layout.columns.map(({ group, items }) => ({
					value: group.value,
					label: group.label,
					count: items.length,
					cards: items.slice(0, SNAPSHOT_CARDS).map((i) => ({ id: i.id, title: recordName(i) })),
					more: Math.max(0, items.length - SNAPSHOT_CARDS),
				})),
				selected: visibleSelection(model, layout).slice(0, 50),
				peek: model.peek,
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
		MovedCard: {
			description:
				'Move a card to the column with value `to` ("" is the empty column); before: a card id in that column, or null for last',
			enabled: (_model, props) => props.readOnly === undefined,
			check: (
				model,
				props,
				message: { readonly item: string; readonly to: string; readonly before?: string | null },
			) => {
				const item = props.records.find((i) => i.id === message.item)
				if (item === undefined) return `There's no card ${message.item}.`
				const locked = lockedReason(props, item, boardGroupBy(props))
				if (locked !== undefined) return locked
				const columns = layoutOf(model, props).columns
				if (!columns.some((c) => c.group.value === message.to)) {
					return `${message.to} isn't a column. Columns: ${columns.map((c) => c.group.value || '""').join(", ")}.`
				}
				return undefined
			},
			settled: (model, props, message: { readonly item: string }) =>
				shownEdit(
					model.pending,
					props.outcomes,
					props.records.find((i) => i.id === message.item),
					boardGroupBy(props),
				)._tag !== "Pending",
		},
		CommittedEdit: {
			description: "Set one field of one card, as on its page: value as the field's kind, or null to clear",
			enabled: (_model, props) => props.readOnly === undefined,
			check: (_model, props, message: { readonly item: string; readonly key: string; readonly value: Value }) => {
				const item = props.records.find((i) => i.id === message.item)
				if (item === undefined) return `There's no card ${message.item}.`
				const locked = lockedReason(props, item, message.key)
				if (locked !== undefined) return locked
				return invalidValue(props.fields.find((p) => p.key === message.key)!, message.value)
			},
			settled: (model, props, message: { readonly item: string; readonly key: string }) =>
				shownEdit(
					model.pending,
					props.outcomes,
					props.records.find((i) => i.id === message.item),
					message.key,
				)._tag !== "Pending",
		},
		ActivatedCard: {
			description: "Open a card",
			check: (_model, props, message: { readonly item: string }) =>
				props.records.some((i) => i.id === message.item) ? undefined : `There's no card ${message.item}.`,
		},
		ClickedPeek: {
			description: "Peek at a card: its fields in a side sheet, without leaving the board",
			check: (_model, props, message: { readonly item: string }) =>
				props.records.some((i) => i.id === message.item) ? undefined : `There's no card ${message.item}.`,
			settled: (model, _props, message: { readonly item: string }) => model.peek === message.item,
		},
		RequestedSelection: {
			description: "Select cards by id, replacing the selection ([] clears it)",
			enabled: (_model, props) => props.selectable !== false,
		},
		ClickedAction: {
			description: "Run one of the board's actions on the selected cards; destructive ones name the selection as the target",
			enabled: (model, props) => model.selected.length > 0 && (props.actions ?? []).length > 0,
			check: (_model, props, message: { readonly action: string }) =>
				(props.actions ?? []).some((a) => a.id === message.action)
					? undefined
					: `${message.action} isn't one of this board's actions.`,
			// one message for every action: destructive ones are consequential, and target the selection
			consequential: (_model, props, message: { readonly action: string }) =>
				(props.actions ?? []).find((a) => a.id === message.action)?.consequential === true,
			confirmationTitle: (_model, props, message: { readonly action: string }) =>
				props.actions?.find((action) => action.id === message.action)?.label,
			targetOf: (model, props) => ({ selected: visibleSelection(model, layoutOf(model, props)) }),
		},
		ClickedCreate: {
			description: "Start a new card in the column with this value",
			enabled: (_model, props) => props.create !== undefined && props.readOnly === undefined,
		},
	},
})

// --- styles ----------------------------------------------------------------------------------------------


/** a board about a phone wide: one column at a time, swiped between */
const NARROW = "@container (max-width: 560px)"

const styles = stylex.create({
	// holds the board and its picker, and passes the board its height so the columns scroll inside it
	menuHost: { display: "flex", flexDirection: "column", flexGrow: 1, minHeight: 0 },
	// the selection's actions float over the rows' foot, so choosing a row never pushes the rows down
	// and the next tap lands where the person aimed
	floatingBar: {
		position: "absolute",
		insetInline: 0,
		bottom: space.lg,
		zIndex: 4,
		boxSizing: "border-box",
		width: "max-content",
		maxWidth: `calc(100% - ${space.xl} - ${space.xl})`,
		marginInline: "auto",
		display: "flex",
		alignItems: "center",
		flexWrap: "wrap",
		gap: space.sm,
		minHeight: `calc(${density.header} - 12px)`,
		paddingInline: space.md,
		paddingBlock: space.xs,
		borderRadius: corner.popover,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.overlay,
		boxShadow: elevation.menu,
		fontSize: font.sm,
		color: color.muted,
		opacity: { default: 1, "@starting-style": 0 },
		translate: { default: "0 0", "@starting-style": { default: "0 8px", "@media (prefers-reduced-motion: reduce)": "0 0" } },
		transitionProperty: "opacity, translate",
		transitionDuration: motion.enter,
		transitionTimingFunction: motion.easeOut,
	},
	root: {
		display: "flex",
		flexDirection: "column",
		height: "100%",
		minHeight: 0,
		position: "relative",
		containerType: "inline-size",
		color: color.fg,
		fontSize: font.base,
	},
	bar: {
		display: "flex",
		alignItems: "center",
		flexWrap: "wrap",
		gap: space.sm,
		minHeight: 36,
		paddingInline: space.lg,
		paddingBlock: space.xs,
		borderBottomWidth: stroke.hairline,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
		fontSize: font.sm,
		color: color.muted,
	},
	barCount: { fontWeight: 500, color: color.fg, marginInlineEnd: space.sm, fontVariantNumeric: "tabular-nums" },
	notice: { color: color.danger, fontSize: font.sm },
	board: {
		display: "flex",
		alignItems: "stretch",
		gap: { default: space.lg, [NARROW]: space.md },
		flexGrow: 1,
		minHeight: 0,
		overflowX: "auto",
		padding: { default: space.lg, [NARROW]: space.md },
		// on a phone a column fills most of the width and a swipe settles on the next one
		scrollSnapType: { default: "none", [NARROW]: "x mandatory" },
		scrollPaddingInline: space.md,
	},
	boardCompact: { gap: space.md, padding: { default: space.md, [NARROW]: space.sm } },
	column: {
		display: "flex",
		flexDirection: "column",
		flexShrink: 0,
		width: { default: boardVars.columnWidth, [NARROW]: "calc(100cqi - 56px)" },
		scrollSnapAlign: "start",
		minHeight: 0,
		borderRadius: corner.card,
		backgroundColor: stylex.firstThatWorks(boardVars.columnBackground, color.raised),
		boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}`,
		transitionProperty: "background-color, box-shadow",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
	},
	columnOver: {
		backgroundColor: color.hover,
		boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.lineStrong}`,
	},
	header: {
		display: "flex",
		alignItems: "center",
		gap: space.sm,
		height: `calc(${density.header} - 12px)`,
		flexShrink: 0,
		paddingInlineStart: space.lg,
		paddingInlineEnd: space.sm,
		fontSize: font.sm,
		fontWeight: 500,
	},
	headerLabel: {
		margin: 0,
		fontSize: "inherit",
		fontWeight: 500,
		overflow: "hidden",
		textOverflow: "ellipsis",
		whiteSpace: "nowrap",
	},
	count: { color: color.faint, fontWeight: 400, fontVariantNumeric: "tabular-nums", flexShrink: 0 },
	total: { color: color.muted, fontWeight: 500, fontVariantNumeric: "tabular-nums", flexShrink: 0, whiteSpace: "nowrap" },
	countOver: {
		paddingInline: space.xs,
		borderRadius: corner.tag,
		backgroundColor: `color-mix(in srgb, ${color.warning} 16%, transparent)`,
		color: color.fg,
		fontWeight: 500,
	},
	headerTools: { display: "flex", alignItems: "center", gap: space.xxs, marginInlineStart: "auto", flexShrink: 0 },
	// the fold button shows on the header's hover or focus, always on a touch screen
	fold: {
		fontSize: font.sm,
		opacity: {
			default: 0,
			":focus-visible": 1,
			":is(header:hover *)": { default: null, "@media (hover: hover) and (pointer: fine)": 1 },
			"@media (hover: none)": 1,
		},
	},
	columnNarrow: { [boardVars.columnWidth]: "240px" },
	columnCollapsed: { width: 44, alignItems: "center" },
	strip: {
		display: "flex",
		flexDirection: "column",
		alignItems: "center",
		gap: space.sm,
		flexGrow: 1,
		width: "100%",
		paddingBlock: space.md,
		borderWidth: 0,
		borderRadius: corner.card,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.sm,
		fontWeight: 500,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	stripLabel: { writingMode: "vertical-rl", maxHeight: 240 },
	quickAdd: { margin: 0, paddingInline: space.sm, paddingBottom: space.sm, flexShrink: 0 },
	quickAddInput: {
		boxSizing: "border-box",
		width: "100%",
		height: { default: `calc(${density.control} + 8px)`, "@media (pointer: coarse)": 44 },
		paddingInline: space.md,
		borderRadius: corner.control,
		borderWidth: stroke.control,
		borderStyle: "solid",
		borderColor: color.lineStrong,
		backgroundColor: color.overlay,
		color: color.fg,
		fontFamily: "inherit",
		fontSize: { default: font.sm, "@media (pointer: coarse)": "1rem" },
		boxShadow: elevation.control,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	emptyAdd: {
		display: "flex",
		alignItems: "center",
		justifyContent: "center",
		gap: space.xs,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: { default: color.faint, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		fontFamily: "inherit",
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	add: {
		width: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": density.control },
		height: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": density.control },
		padding: 0,
		borderWidth: 0,
		borderRadius: corner.control,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.selected } },
		color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		transitionProperty: "background-color, color",
		transitionDuration: motion.fast,
		fontSize: font.lg,
		lineHeight: 1,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	viewport: {
		flexGrow: 1,
		minHeight: 0,
		overflowY: "auto",
		overscrollBehavior: "contain",
		paddingInline: space.sm,
		paddingBottom: space.sm,
		outline: { default: "none", ":focus": "2px solid transparent" },
	},
	list: { display: "flex", flexDirection: "column", gap: space.sm, margin: 0, padding: 0, listStyle: "none" },
	listCompact: { gap: space.xs },
	slot: { position: "relative" },
	card: {
		position: "relative",
		display: "flex",
		flexDirection: "column",
		gap: space.md,
		boxSizing: "border-box",
		padding: space.lg,
		borderRadius: `calc(${corner.card} - 4px)`,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: { default: color.line, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.lineStrong } },
		[boardCard.background]: stylex.firstThatWorks(boardVars.cardBackground, color.overlay),
		backgroundColor: boardCard.background,
		boxShadow: elevation.card,
		cursor: "default",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		outlineOffset: 1,
		transitionProperty: "border-color, opacity, box-shadow, background-color",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
	},
	cardCompact: { gap: space.sm, padding: space.md },
	cardPeeked: { boxShadow: `0 0 0 2px ${color.focusRing}` },
	cardSelected: {
		borderColor: { default: color.fg, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		boxShadow: `0 0 0 3px color-mix(in srgb, ${color.fg} 8%, transparent)`,
	},
	cardDragging: { opacity: 0.4 },
	cardPending: { opacity: 0.75 },
	cardRefused: { borderColor: { default: color.danger, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.danger } } },
	cardLocked: { cursor: "not-allowed" },
	cardAttention: { backgroundColor: `color-mix(in srgb, ${color.warning} 4%, ${boardCard.background})` },
	// clears the peek button, which grows to a 40px target on touch; left out when it would be empty
	top: { display: "flex", alignItems: "center", gap: space.sm, minHeight: 18, paddingInlineEnd: { default: 24, "@media (pointer: coarse)": 40 } },
	check: {
		display: "inline-flex",
		alignItems: "center",
		justifyContent: "center",
		width: 14,
		height: 14,
		flexShrink: 0,
		borderRadius: corner.tag,
		backgroundColor: color.fg,
		color: color.app,
		fontSize: 10,
		fontWeight: 700,
	},
	peek: {
		position: "absolute",
		top: space.sm,
		insetInlineEnd: space.sm,
		display: "inline-flex",
		alignItems: "center",
		justifyContent: "center",
		width: { default: 24, "@media (pointer: coarse)": density.control },
		height: { default: 24, "@media (pointer: coarse)": density.control },
		padding: 0,
		borderWidth: { default: 1, "@media (pointer: coarse)": 0 },
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.control,
		backgroundColor: { default: color.overlay, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		fontSize: font.sm,
		lineHeight: 1,
		cursor: "pointer",
		// shows on the card's hover or focus, always on a touch screen
		opacity: {
			default: 0,
			":focus-visible": 1,
			":is([data-card]:hover *)": { default: null, "@media (hover: hover) and (pointer: fine)": 1 },
			":is([data-card]:focus-visible *)": 1,
			"@media (hover: none)": 1,
		},
		transitionProperty: "opacity, background-color, color",
		transitionDuration: { default: motion.fast, "@media (prefers-reduced-motion: reduce)": "0s" },
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	anchor: {
		position: "absolute",
		insetInline: 0,
		bottom: 0,
		height: 1,
		padding: 0,
		borderWidth: 0,
		opacity: 0,
		pointerEvents: "none",
		backgroundColor: "transparent",
	},
	prefix: { color: color.faint, fontSize: font.sm, fontVariantNumeric: "tabular-nums" },
	corner: { marginInlineStart: "auto", display: "flex", alignItems: "center", gap: space.xs },
	title: {
		// first on a card with no top row: it clears the peek button itself
		paddingInlineEnd: { default: 0, ":first-child": { default: 24, "@media (pointer: coarse)": 40 } },
		display: "-webkit-box",
		WebkitBoxOrient: "vertical",
		WebkitLineClamp: 2,
		overflow: "hidden",
		fontSize: font.sm,
		fontWeight: 500,
		lineHeight: 1.45,
		color: "inherit",
		textDecoration: "none",
		overflowWrap: "anywhere",
	},
	note: { color: color.faint, fontSize: font.sm, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	footer: { display: "flex", alignItems: "center", flexWrap: "wrap", gap: space.xs },
	chip: {
		display: "inline-flex",
		alignItems: "center",
		gap: space.xs,
		maxWidth: "100%",
		height: 20,
		boxSizing: "border-box",
		paddingInline: { default: space.sm, ":has(> [data-tone])": 0 },
		borderRadius: corner.pill,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: { default: color.line, ":has(> [data-tone])": "transparent" },
		color: color.muted,
		fontSize: font.xs,
		fontWeight: 500,
		fontVariantNumeric: "tabular-nums",
		overflow: "hidden",
	},
	chipCompact: { paddingInline: 0, minWidth: 20, justifyContent: "center" },
	refusal: {
		display: "flex",
		alignItems: "flex-start",
		gap: space.xs,
		color: color.danger,
		fontSize: font.xs,
		lineHeight: 1.4,
	},
	dismiss: {
		marginInlineStart: "auto",
		borderWidth: 0,
		padding: 0,
		backgroundColor: "transparent",
		color: "inherit",
		cursor: "pointer",
		fontSize: font.sm,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	indicator: {
		position: "absolute",
		insetInline: 0,
		top: -5,
		height: 2,
		borderRadius: corner.pill,
		backgroundColor: color.accent,
		pointerEvents: "none",
	},
	indicatorEnd: { position: "relative", top: 0, marginTop: 2 },
	empty: {
		marginInline: space.xs,
		paddingBlock: space.xl,
		borderRadius: `calc(${corner.card} - 4px)`,
		borderWidth: stroke.hairline,
		borderStyle: "dashed",
		borderColor: color.line,
		color: color.faint,
		fontSize: font.sm,
		textAlign: "center",
	},
	skeleton: { height: 72, borderRadius: corner.control, backgroundColor: color.hover, boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}` },
	positioner: { margin: 0, padding: 0, borderWidth: 0, backgroundColor: "transparent", outline: { default: "none", ":focus": "2px solid transparent" } },
	menu: {
		width: 248,
		overflow: "hidden",
		borderRadius: corner.popover,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.overlay,
		color: color.fg,
		boxShadow: elevation.menu,
	},
	menuHead: {
		display: "flex",
		alignItems: "center",
		justifyContent: "space-between",
		gap: space.sm,
		paddingInline: space.lg,
		paddingTop: space.sm,
		color: color.faint,
		fontSize: font.xs,
		fontWeight: 500,
	},
	menuInput: {
		boxSizing: "border-box",
		width: "100%",
		height: `calc(${density.control} + 4px)`,
		paddingInline: space.lg,
		borderWidth: 0,
		borderBottomWidth: stroke.control,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
		backgroundColor: "transparent",
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.base,
		outline: { default: "none", ":focus": "2px solid transparent" },
	},
	menuList: { maxHeight: 280, overflowY: "auto", overscrollBehavior: "contain", padding: space.xs },
	menuItem: {
		display: "flex",
		alignItems: "center",
		gap: space.md,
		height: density.control,
		paddingInline: space.md,
		borderRadius: `calc(${corner.control} - 2px)`,
		fontSize: font.sm,
		cursor: "default",
		outline: { default: "none", ":focus": "2px solid transparent" },
		backgroundColor: { default: "transparent", ":is([data-highlighted])": color.hover },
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

const HANDLED = new Set(["ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight", "Home", "End", "Enter", "Escape", "a", "A"])

export const Board = Html.component({
	name: "Board",
	props: BoardProps,
	model: BoardModel,
	message: BoardMessage,
	events: BoardEvents,
	reads: { locale: localeSource, toast: { owner: ToastProvider, optional: true }, direction },
	slots: ["empty"],
	restore: (model) => ({
		...model,
		nonce: makeRequestNonce(),
		dragging: null,
		over: null,
		scroll: null,
		picking: null,
		query: "",
		adding: null,
		draft: "",
	}),
}).make({
	init: () => ({
		nonce: makeRequestNonce(),
		seq: 0,
		focus: null,
		selected: [],
		anchor: null,
		pending: [],
		dismissed: [],
		toasted: [],
		placed: [],
		dragging: null,
		over: null,
		scroll: null,
		said: "",
		following: null,
		peek: null,
		picking: null,
		query: "",
		collapsed: [],
		adding: null,
		draft: "",
	}),
	subscriptions: ($) => [
		BoardAgent($),
		RefusalToasts(untoasted($.model.pending, $.props.records, $.props.outcomes, $.model.toasted), (requests) =>
			BoardMessage.RefusedEdits({ requests }),
		),
	],
	update: ($, message) => {
		const props = $.props
		const model = $.model
		const layout = layoutOf(model, withLocale($, props))
		const groupBy = layout.groupBy
		const pending = prunePending(model.pending, props.records, props.outcomes, model.dismissed)
		// a placement holds until the app's order shows the card there, or the card's move settles
		const placed = model.placed.filter(({ item, before }) => {
			const card = layout.byId.get(item)
			if (card === undefined) return false
			const column = props.records.filter(
				(i) => groupValue(i.values[groupBy]) === groupValue(shownValue(model, props, card, groupBy)),
			)
			const at = column.findIndex((i) => i.id === item)
			const next = column[at + 1]?.id ?? null
			return next !== before
		})
		const columnOf = (itemId: string) => layout.columns[layout.at.get(itemId)?.[0] ?? 0]?.group.value ?? ""
		const scrollTo = (itemId: string) => ({
			group: columnOf(itemId),
			to: { target: { _tag: "Key" as const, key: itemId }, align: "nearest" as const, id: model.seq },
		})

		/** asks to move a card to a column (and a place in it) */
		const move = (itemId: string, to: string, before: string | null | undefined, follow = false) => {
			const item = layout.byId.get(itemId)
			const column = layout.columns.find((c) => c.group.value === to)
			if (item === undefined || column === undefined || lockedReason(props, item, groupBy) !== undefined) {
				return $.evolve({ dragging: null, over: null })
			}
			const current = shownValue(model, props, item, groupBy)
			const sameColumn = groupValue(current) === to
			const target = before === undefined || props.reorderable !== true ? undefined : before
			const placing = target === undefined || target === itemId ? [] : [{ item: itemId, before: target }]
			const base = {
				dragging: null,
				over: null,
				placed: [...placed.filter((p) => p.item !== itemId), ...placing].slice(-20),
			}
			if (sameColumn) {
				if (target === undefined) return $.evolve({ dragging: null, over: null })
				const step = $.evolve({
					...base,
					said: `Moved ${recordName(item)}.`,
					following: follow ? itemId : model.following,
				}).emit(BoardEvents.RequestedReorder({ item: itemId, before: target }))
				return follow ? step.run(focusCard(itemId)) : step
			}
			const property = layout.property!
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
			const request = `${model.nonce}.${model.seq}`
			let step = $.evolve({
				...base,
				seq: model.seq + 1,
				pending: [...pending, { request, item: itemId, key: groupBy, value }],
				said: `Moved ${recordName(item)} to ${column.group.label}.`,
			}).emit(BoardEvents.RequestedEdit({ request, item: itemId, key: groupBy, value }))
			if (target !== undefined) step = step.emit(BoardEvents.RequestedReorder({ item: itemId, before: target }))
			// the keyboard's focus goes with the card into its new column, which opens if it was folded
			return follow
				? step
						.evolve({
							collapsed: model.collapsed.filter((g) => g !== to),
							focus: itemId,
							following: itemId,
							scroll: { group: to, to: { target: { _tag: "Key", key: itemId }, align: "nearest", id: model.seq } },
						})
						.run(focusCard(itemId))
				: step
		}

		/** one request per card whose value changes; locked cards and invalid values are skipped */
		const editMany = (targets: ReadonlyArray<string>, key: string, valueFor: (item: Item) => Value) => {
			const field = props.fields.find((f) => f.key === key)
			if (field === undefined) return { seq: model.seq, edits: [] as ReadonlyArray<Edit> }
			let seq = model.seq
			const edits: Array<Edit> = []
			for (const id of targets) {
				const item = layout.byId.get(id)
				if (item === undefined || lockedReason(props, item, key) !== undefined) continue
				const value = valueFor(item)
				if (invalidValue(field, value) !== undefined || sameValue(shownValue(model, props, item, key), value)) continue
				edits.push({ request: `${model.nonce}.${seq}`, item: id, key, value })
				seq++
			}
			return { seq, edits }
		}

		const changeSelection = (selected: ReadonlyArray<string>, anchor: string | null) => {
			const next = [...new Set(selected)]
			const step = $.evolve({ selected: next, anchor, pending })
			return sameValue(next, model.selected) ? step : step.emit(BoardEvents.Selected({ items: next }))
		}

		const toggleOne = (itemId: string) =>
			props.selectable === false
				? $.model
				: model.selected.includes(itemId)
					? changeSelection(
							model.selected.filter((id) => id !== itemId),
							itemId,
						)
					: changeSelection([...model.selected, itemId], itemId)

		const focusOn = (item: Item) =>
			$.evolve({ focus: item.id, following: null, scroll: scrollTo(item.id), seq: model.seq + 1 }).run(
				focusCard(item.id),
			)

		/** applies a pick from a shortcut's picker to the focused card, or the selection it's in */
		const applyPick = (value: string, checked: boolean | undefined) => {
			const picking = model.picking
			if (picking === null) return $.model
			const field = props.fields.find((f) => f.key === picking.key)
			if (field === undefined) return $.evolve({ picking: null, query: "" })
			const targets = shortcutTargets(picking.item, visibleSelection(model, layout))
			const many = picksMany(field)
			const { seq, edits } = editMany(targets, field.key, (item) => {
				if (!many) return pickedValue(field, value === NONE ? null : value)
				const current = shownValue(model, props, item, field.key)
				const list = Array.isArray(current) ? current : []
				return checked === false ? list.filter((v) => v !== value) : [...list.filter((v) => v !== value), value]
			})
			const label = choicesOf(field).find((o) => o.value === value)?.label ?? field.empty ?? "none"
			let step = $.evolve({
				seq,
				pending: [...pending, ...edits],
				said:
					edits.length === 0
						? model.said
						: `${field.label} ${many && checked === false ? "without" : "set to"} ${label} on ${countLabel($, edits.length, "card")}.`,
				...(many ? {} : { picking: null, query: "", following: picking.item, focus: picking.item }),
			})
			for (const edit of edits) step = step.emit(BoardEvents.RequestedEdit(edit))
			// a pick on the grouping field moves the cards: focus goes with the focused one
			return many ? step : step.run(focusCard(picking.item))
		}

		return BoardMessage.match(message, {
			// the card being followed got focus once its move was answered: following ends. Other focus moves
			// (the move's own, the list's when a card leaves it) keep it, so a refused card takes focus back
			FocusedCard: ({ item }) =>
				item === model.following &&
				shownEdit(model.pending, props.outcomes, layout.byId.get(item), groupBy)._tag !== "Pending"
					? $.evolve({ focus: item, following: null, scroll: scrollTo(item), seq: model.seq + 1 })
					: model.focus === item
						? $.model
						: $.evolve({ focus: item }),
			PressedKey: ({ key, shift, alt, mod }) => {
				const first = layout.columns.find((c) => c.items.length > 0)?.items[0]
				const focusId = model.focus !== null && layout.at.has(model.focus) ? model.focus : first?.id
				if (focusId === undefined) return $.model
				const [ci, ri] = layout.at.get(focusId)!
				const column = layout.columns[ci]!
				const item = column.items[ri]!
				if (mod && (key === "a" || key === "A")) {
					return props.selectable === false
						? $.model
						: changeSelection(
								[...layout.byId.keys()],
								model.anchor,
							)
				}
				const intent = collectionIntent({ key, shift, alt, mod }, boardShortcuts(props))
				if (intent !== null) {
					switch (intent._tag) {
						case "Move": {
							const next = column.items[ri + intent.by]
							if (next === undefined) return $.model
							if (!intent.extend || props.selectable === false) return focusOn(next)
							// Shift+j/k: the card left and the one reached join the selection
							const step = changeSelection([...model.selected, item.id, next.id], model.anchor ?? item.id)
							return step
								.evolve({ focus: next.id, following: null, scroll: scrollTo(next.id), seq: model.seq + 1 })
								.run(focusCard(next.id))
						}
						case "Select":
							return toggleOne(item.id)
						case "Peek":
							return $.evolve({ peek: item.id, focus: item.id, picking: null })
						case "Shortcut": {
							const field = props.fields.find((f) => f.key === intent.field)
							if (field === undefined || lockedReason(props, item, field.key) !== undefined) return $.model
							if (editorOf(field) === "toggle") {
								const next = shownValue(model, props, item, field.key) !== true
								const { seq, edits } = editMany(
									shortcutTargets(item.id, visibleSelection(model, layout)),
									field.key,
									() => next,
								)
								let step = $.evolve({ seq, pending: [...pending, ...edits] })
								for (const edit of edits) step = step.emit(BoardEvents.RequestedEdit(edit))
								return step
							}
							return $.evolve({ picking: { item: item.id, key: field.key }, query: "", focus: item.id })
						}
					}
				}
				switch (key) {
					case "ArrowDown":
					case "ArrowUp": {
						const delta = key === "ArrowDown" ? 1 : -1
						if (alt && props.reorderable === true) {
							const others = column.items.filter((i) => i.id !== item.id)
							const at = ri + delta
							if (at < 0 || at > others.length) return $.model
							return move(item.id, column.group.value, others[at]?.id ?? null, true)
						}
						const next = column.items[ri + delta]
						return next === undefined ? $.model : focusOn(next)
					}
					case "ArrowLeft":
					case "ArrowRight": {
						const delta = inlineKey(key, $.reads.direction) === "ArrowRight" ? 1 : -1
						if (mod) {
							const target = layout.columns[ci + delta]
							return target === undefined ? $.model : move(item.id, target.group.value, undefined, true)
						}
						// the nearest column with cards, at about the same height
						for (let c = ci + delta; c >= 0 && c < layout.columns.length; c += delta) {
							const target = layout.columns[c]!
							if (model.collapsed.includes(target.group.value)) continue
							const cards = target.items
							if (cards.length > 0) return focusOn(cards[Math.min(ri, cards.length - 1)]!)
						}
						return $.model
					}
					case "Home":
					case "End": {
						const next = key === "Home" ? column.items[0] : column.items.at(-1)
						return next === undefined ? $.model : focusOn(next)
					}
					case "Enter":
						return $.emit(BoardEvents.RequestedOpen({ item: item.id }))
					case "Escape":
						return model.selected.length > 0 ? changeSelection([], null) : $.model
					default:
						return $.model
				}
			},
			ClickedCard: ({ item, shift, mod }) =>
				shift || mod
					? toggleOne(item)
					: $.evolve({ focus: item, following: null }).emit(BoardEvents.RequestedOpen({ item })),
			ClickedPeek: ({ item }) =>
				layout.byId.has(item) ? $.evolve({ peek: item, focus: item, picking: null, query: "" }) : $.model,
			ActivatedCard: ({ item }) => (layout.byId.has(item) ? $.emit(BoardEvents.RequestedOpen({ item })) : $.model),
			MovedCard: ({ item, to, before }) => move(item, to, before),
			CommittedEdit: ({ item: itemId, key, value }) => {
				const item = layout.byId.get(itemId)
				const property = props.fields.find((p) => p.key === key)
				if (item === undefined || property === undefined || lockedReason(props, item, key) !== undefined) return $.model
				if (key === groupBy) return move(itemId, groupValue(value), undefined)
				const { seq, edits } = editMany([itemId], key, () => value)
				let step = $.evolve({ seq, pending: [...pending, ...edits] })
				for (const edit of edits) step = step.emit(BoardEvents.RequestedEdit(edit))
				return edits.length === 0 ? $.model : step
			},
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
					: $.emit(BoardEvents.RequestedAction({ action, items }))
			},
			ClickedCreate: ({ group }) => {
				if (props.create === undefined || props.readOnly !== undefined) return $.model
				if (props.quickAdd !== true) return $.emit(BoardEvents.RequestedCreate({ group }))
				return $.evolve({
					adding: group,
					draft: model.adding === group ? model.draft : "",
					collapsed: model.collapsed.filter((g) => g !== group),
				}).run(HtmlCommand.focus(QuickAdd, () => Component.noop))
			},
			ToggledColumn: ({ group }) =>
				$.evolve({
					collapsed: model.collapsed.includes(group)
						? model.collapsed.filter((g) => g !== group)
						: [...model.collapsed, group],
					adding: model.adding === group ? null : model.adding,
				}),
			UpdatedQuickAdd: ({ text }) => $.evolve({ draft: text }),
			SubmittedQuickAdd: () => {
				const title = model.draft.trim()
				if (model.adding === null) return $.model
				// an empty Enter is done adding; a title asks for its record and leaves the field for the next
				if (title === "") return $.evolve({ adding: null, draft: "" })
				return $.evolve({ draft: "", said: `Asked to add ${title}.` }).emit(
					BoardEvents.RequestedCreate({ group: model.adding, title }),
				)
			},
			PressedQuickAddKey: ({ key }) =>
				key === "Escape" && model.adding !== null ? $.evolve({ adding: null, draft: "" }) : $.model,
			// leaving the field keeps a typed title, so a click elsewhere loses nothing
			BlurredQuickAdd: () =>
				model.adding !== null && model.draft.trim() === "" ? $.evolve({ adding: null, draft: "" }) : $.model,
			ClickedDismissRefusal: ({ request }) =>
				$.evolve({
					dismissed: [...model.dismissed.slice(-49), request],
					pending: pending.filter((e) => e.request !== request),
				}),
			StartedDrag: ({ item }) => $.evolve({ dragging: item, focus: item }),
			EndedDrag: () =>
				model.dragging === null && model.over === null ? $.model : $.evolve({ dragging: null, over: null }),
			DraggedOver: ({ group, item, below }) => {
				const column = layout.columns.find((c) => c.group.value === group)
				if (column === undefined) return $.model
				const others = column.items.filter((i) => i.id !== model.dragging)
				const at = item === null ? others.length : others.findIndex((i) => i.id === item) + (below ? 1 : 0)
				const over = { group, before: props.reorderable === true ? (others[at]?.id ?? null) : null }
				return model.over?.group === over.group && model.over.before === over.before ? $.model : $.evolve({ over })
			},
			DroppedCard: ({ item, group, on, below }) => {
				if (item === on) return $.evolve({ dragging: null, over: null })
				const column = layout.columns.find((c) => c.group.value === group)
				const others = (column?.items ?? []).filter((i) => i.id !== item)
				const at = on === null ? others.length : others.findIndex((i) => i.id === on) + (below ? 1 : 0)
				return move(item, group, props.reorderable === true ? (others[at]?.id ?? null) : undefined)
			},
			PickedShortcutMenuChoice: ({ value, checked }) => applyPick(value, checked),
			RequestedCloseShortcutMenu: () =>
				model.picking === null
					? $.model
					: $.evolve({ picking: null, query: "" }).run(focusCard(model.picking.item)),
			RequestedQueryShortcutMenu: ({ query }) => $.evolve({ query }),
			ClosedPeek: () =>
				model.peek === null
					? $.model
					: $.evolve({ peek: null, focus: model.peek, following: null }).run(focusCard(model.peek)),
			SteppedPeek: ({ by }) => {
				if (model.peek === null) return $.model
				const next = layout.order[layout.order.indexOf(model.peek) + by]
				return next === undefined
					? $.model
					: $.evolve({ peek: next, focus: next, scroll: scrollTo(next), seq: model.seq + 1 })
			},
			OpenedPeekRecord: () =>
				model.peek === null ? $.model : $.emit(BoardEvents.RequestedOpen({ item: model.peek })),
			RefusedEdits: ({ requests }) => {
				const base = $.evolve({
					toasted: [...model.toasted, ...requests.filter((r) => !model.toasted.includes(r))].slice(-50),
				})
				const [first, ...rest] = refusalToasts(requests, model.pending, props.records, props.fields, props.outcomes)
				if (first === undefined) return base
				let step = base.send(ToastProvider, first)
				for (const toast of rest) step = step.send(ToastProvider, toast)
				return step
			},
			CompletedFocus: ({ found, item, retry }) =>
				found || retry >= 3
					? $.model
					: $.run(HtmlCommand.waitForPaint(() => BoardMessage.CompletedWaitForPaint({ item, retry: retry + 1 }))),
			CompletedWaitForPaint: ({ item, retry }) => $.run(focusCard(item, retry)),
		})
	},
	view: (h, model) => {
		const props = h.props
		const layout = layoutOf(model, withLocale(h, props))
		const groupBy = layout.groupBy
		const view = viewOf(props.view, "board")
		const selectable = props.selectable !== false
		const compact = props.density === "compact"
		const selected = new Set(visibleSelection(model, layout))
		const refused = refusals(model.pending, props.records, props.outcomes).filter(
			(r) => !model.dismissed.includes(r.request),
		)
		const focusId =
			model.focus !== null && layout.at.has(model.focus)
				? model.focus
				: layout.columns.find((c) => c.items.length > 0)?.items[0]?.id
		const shown = visibleFields(props.fields, view)
		const cardProperties = (
			props.card?.filter((c) => !view.hidden.includes(c.key)) ??
			shown.filter((p) => p.key !== groupBy).map((p): BoardCardProperty => ({ key: p.key }))
		).flatMap((c) => {
			const property = props.fields.find((p) => p.key === c.key)
			return property === undefined ? [] : [{ ...c, property }]
		})
		const draggable = props.readOnly === undefined && layout.property?.readOnly === undefined
		const hintId = h.id("hint")
		const pickerTriggerId = h.id("picker")
		const pickingField = model.picking === null ? undefined : props.fields.find((f) => f.key === model.picking!.key)
		const pickingItem = model.picking === null ? undefined : layout.byId.get(model.picking.item)
		const menuOpen = pickingField !== undefined && pickingItem !== undefined
		const pickingValue = menuOpen ? shownValue(model, props, pickingItem, pickingField.key) : null
		const menuItems = menuOpen ? pickerItems(pickingField, pickingValue) : []
		const pickingCount =
			model.picking === null ? 0 : shortcutTargets(model.picking.item, [...selected]).length
		const peeked = model.peek === null ? undefined : layout.byId.get(model.peek)

		const actionBar =
			selectable && selected.size > 0
				? h.div.attrs({ role: "toolbar", "aria-label": t(h, "board.labelSelectedCards", { label: props.label }), ...sx(styles.floatingBar) }).children(
						h.span.attrs(sx(styles.barCount)).children(t(h, "board.sizeSelected", { size: selected.size })),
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
								.on("click", BoardMessage.ClickedAction({ action: a.id }))
								.children(a.label),
						),
						h.button
							.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })) })
							.on("click", BoardMessage.ClickedClearSelection())
							.children(t(h, "board.clear")),
					)
				: null
		const notice =
			props.notice !== null && props.notice !== undefined
				? h.div
						.attrs(sx(styles.bar))
						.children(h.span.attrs({ role: "status", ...sx(styles.notice) }).children(props.notice))
				: null

		if (props.loading === true) {
			return h.div.attrs({ "aria-busy": "true", "aria-label": props.label, ...sx(styles.root) }).children(
				h.div.attrs(sx(styles.board, compact && styles.boardCompact)).children(
					...[0, 1, 2, 3].map((c) =>
						h.div
							.key(String(c))
							.attrs(sx(styles.column, props.columnWidth === "narrow" && styles.columnNarrow))
							.children(
								h.div.attrs(sx(styles.header)),
								h.div
									.attrs(sx(styles.list, styles.viewport))
									.children(
										...[0, 1, 2].slice(0, 3 - (c % 2)).map((r) => h.div.key(String(r)).attrs(sx(styles.skeleton))),
									),
							),
					),
				),
			)
		}

		return h.div.attrs(sx(styles.root)).children(
			actionBar,
			notice,
			h.div
				.attrs({ "aria-live": "polite", ...sx(styles.live) })
				.children(refused.length > 0 ? refused.at(-1)!.message : model.said),
			h.p
				.attrs({ id: hintId, hidden: "" })
				.children(
					draggable ? t(h, "board.jAndKMove") : t(h, "board.jAndKMove2"),
				),
			Menu(h, {
				props: {
					open: menuOpen,
					triggerId: menuOpen ? pickerTriggerId : null,
					items: menuItems,
					query: model.query,
					autoHighlight: "always",
					side: "bottom",
					align: "start",
					sideOffset: 6,
					finalFocus: false,
				},
				onEmit: only({
					RequestedClose: () => BoardMessage.RequestedCloseShortcutMenu(),
					RequestedQuery: ({ query }) => BoardMessage.RequestedQueryShortcutMenu({ query }),
					Picked: ({ value, checked }) => BoardMessage.PickedShortcutMenuChoice({ value, checked }),
				}),
				view: (menu) => {
					const cardView = (item: Item, column: Column) => {
						const isFocus = item.id === focusId
						const isSelected = selected.has(item.id)
						const moving = shownEdit(model.pending, props.outcomes, item, groupBy)
						const pendingAny = model.pending.some(
							(e) => e.item === item.id && shownEdit(model.pending, props.outcomes, item, e.key)._tag === "Pending",
						)
						const cardRefusals = refused.filter((r) => r.item === item.id)
						const locked = lockedReason(props, item, groupBy)
						const valueOf = (key: string) => shownValue(model, props, item, key)
						const corner = cardProperties.filter((c) => c.at === "corner")
						const footer = cardProperties.filter((c) => {
							if (c.at === "corner") return false
							const value = valueOf(c.key)
							if (c.property.kind === "checkbox") return value === true
							// an unrated card shows no empty stars
							if (c.property.kind === "rating") return typeof value === "number" && value > 0
							return !isEmpty(value) || c.property.error !== undefined
						})
						const described = [
							column.group.label,
							...cardProperties.flatMap((c) => {
								const text = formatValue(c.property, valueOf(c.key), localeOf(h, props.locale))
								return text === "" ? [] : [`${c.property.label}: ${text}`]
							}),
						].join(". ")
						const name = recordName(item)
						const picking = menuOpen && model.picking?.item === item.id
						// why this card can't move, where keyboard and touch reach it (the board's own
						// read-only reason shows once, not on every card)
						const lockNote = locked !== undefined && locked !== props.readOnly ? locked : undefined
						const lockHint = lockNote === undefined ? undefined : cellHintId(hintId, item.id)
						const card = h.div
							.ref(Card.at(item.id))
							.onMount(FollowFocus({ want: model.following === item.id }))
							.attrs({
								role: "article",
								"aria-roledescription": t(h, "board.card"),
								"aria-label": name,
								// an article can't carry aria-selected, so the description says it
								"aria-description": selectable && isSelected ? t(h, "board.selectedDescribed", { described }) : described,
								"aria-describedby": lockHint === undefined ? hintId : `${lockHint} ${hintId}`,
								"data-selected": selectable ? String(isSelected) : undefined,
								"aria-busy": pendingAny ? "true" : undefined,
								"aria-disabled": locked === undefined ? undefined : "true",
								"data-card": "",
								tabindex: isFocus ? "0" : "-1",
								...sx(
									...cellHintHost,
									styles.card,
									compact && styles.cardCompact,
									isSelected && styles.cardSelected,
									item.attention && styles.cardAttention,
									model.peek === item.id && styles.cardPeeked,
									model.dragging === item.id && styles.cardDragging,
									moving._tag === "Pending" && styles.cardPending,
									cardRefusals.length > 0 && styles.cardRefused,
									locked !== undefined && draggable && styles.cardLocked,
								),
							})
							.on("focusin", BoardMessage.FocusedCard({ item: item.id }))
							.on("click", ({ shift, ctrl, meta }) => BoardMessage.ClickedCard({ item: item.id, shift, mod: ctrl || meta }))
							.children(
								(item.prefix !== undefined || item.busy !== undefined || corner.length > 0) && h.div.attrs(sx(styles.top)).children(
									item.prefix !== undefined && h.span.attrs(sx(styles.prefix)).children(item.prefix),
									item.busy !== undefined && BusyMark(h, item.busy),
									corner.length > 0 &&
										h.span.attrs(sx(styles.corner)).children(
											...corner.map((c) =>
												h.span.key(c.key).children(
													ValueView(h, {
														property: c.property,
														value: valueOf(c.key),
														iconOnly: true,
														locale: localeOf(h, props.locale),
													}),
												),
											),
										),
								),
								item.href === undefined
									? h.span.attrs({ dir: "auto", ...sx(styles.title) }).children(item.title)
									: h.a.attrs({ href: item.href, tabindex: "-1", dir: "auto", ...sx(styles.title) }).children(item.title),
								item.note !== undefined && h.span.attrs(sx(styles.note)).children(item.note),
								footer.length > 0 &&
									h.div.attrs(sx(styles.footer)).children(
										...footer.map((c) =>
											h.span
												.key(c.key)
												.attrs({
													title: `${c.property.label}: ${formatValue(c.property, valueOf(c.key), localeOf(h, props.locale))}`,
													...sx(styles.chip, c.iconOnly === true && styles.chipCompact),
												})
												.children(
													c.property.kind === "checkbox"
														? [h.span.attrs({ "aria-hidden": "true", ...sx(styles.check) }).children("✓"), c.property.label]
														: ValueView(h, {
																property: c.property,
																value: valueOf(c.key),
																iconOnly: c.iconOnly === true,
																locale: localeOf(h, props.locale),
															}),
													CellMarks(h, item.cells?.[c.key]),
												),
										),
									),
								...cardRefusals.map((r) =>
									h.div
										.key(r.request)
										.attrs(sx(styles.refusal))
										.children(
											h.span.children(r.message),
											h.button
												.attrs({ type: "button", tabindex: "-1", "aria-label": t(h, "board.dismiss"), ...sx(styles.dismiss) })
												.on("click", BoardMessage.ClickedDismissRefusal({ request: r.request }))
												.children("×"),
										),
								),
								h.button
									.attrs({ type: "button", tabindex: "-1", "aria-label": t(h, "board.peekAtName", { name }), title: t(h, "board.peekSpace"), ...sx(styles.peek) })
									.on("click", BoardMessage.ClickedPeek({ item: item.id }))
									.children("⤢"),
								picking &&
									menu
										.trigger({ element: h.button.attr("id", pickerTriggerId) })
										.attrs({
											tabindex: "-1",
											"aria-label": t(h, "board.labelOfValue", { label: pickingField.label, value: (pickingCount > 1 ? t(h, "board.pickingcountCards", { pickingCount }) : name) }),
											...sx(styles.anchor),
										}),
								lockHint !== undefined && lockNote !== undefined && CellHint(h, lockHint, lockNote),
							)
						return draggable && locked === undefined
							? card
									.draggable({ [DRAG_TYPE]: item.id })
									.on("dragstart", BoardMessage.StartedDrag({ item: item.id }))
									.on("dragend", BoardMessage.EndedDrag())
							: card
					}

					const totalField = props.total === undefined ? undefined : props.fields.find((f) => f.key === props.total)
					const columnView = (column: Column) => {
						const { group, items } = column
						const headingId = h.id("column", group.value)
						const over = model.dragging !== null && model.over?.group === group.value
						const scrollTo = model.scroll?.group === group.value ? model.scroll.to : undefined
						const sized = { keys: items.map((i) => i.id), itemSize: compact ? 80 : 96, initialCount: 24, overscan: 4 }
						const limit = props.limits?.[group.value]
						const overLimit = limit !== undefined && items.length > limit
						const cardsLabel =
							limit === undefined
								? countLabel(h, items.length, "card", localeOf(h, props.locale))
								: t(h, overLimit ? "board.nOfLimitOver" : "board.nOfLimit", { n: formatNumber(items.length, localeOf(h, props.locale)), limit: countLabel(h, limit, "card", localeOf(h, props.locale)) })
						const canAdd = props.create !== undefined && props.readOnly === undefined
						const collapsed = model.collapsed.includes(group.value)
						const drop = () =>
							h.section
								.key(group.value || ":none")
								.dropTarget({ accepts: [DRAG_TYPE], dropEffect: "move" })
								.on("dragover", () => BoardMessage.DraggedOver({ group: group.value, item: null, below: true }))
								.on("drop", ({ data }) =>
									data[DRAG_TYPE] === undefined
										? undefined
										: BoardMessage.DroppedCard({
												item: data[DRAG_TYPE],
												group: group.value,
												on:
													over && model.over?.before !== null && model.over?.before !== undefined ? model.over.before : null,
												below: false,
											}),
								)
						// a folded column is a narrow strip that still takes drops; pressing it opens the column
						if (collapsed) {
							return drop()
								.attrs({ "aria-labelledby": headingId, ...sx(styles.column, props.columnWidth === "narrow" && styles.columnNarrow, styles.columnCollapsed, over && styles.columnOver) })
								.children(
									h.button
										.attrs({
											type: "button",
											"aria-expanded": "false",
											"aria-label": t(h, "board.showLabelCountlabel", { label: group.label, countLabel: cardsLabel }),
											title: t(h, "board.showLabel", { label: group.label }),
											...sx(styles.strip),
										})
										.on("click", BoardMessage.ToggledColumn({ group: group.value }))
										.children(
											group.glyph !== undefined && GlyphView(h, group.glyph),
											h.h3.attrs({ id: headingId, ...sx(styles.headerLabel, styles.stripLabel) }).children(group.label),
											h.span.attrs({ "aria-hidden": "true", ...sx(styles.count, overLimit && styles.countOver) }).children(
												limit === undefined ? String(items.length) : `${items.length}/${limit}`,
											),
										),
								)
						}
						const composer =
							model.adding === group.value &&
							h.form
								.attrs(sx(styles.quickAdd))
								.on("submit", BoardMessage.SubmittedQuickAdd(), { preventDefault: true })
								.children(
									h.input
										.ref(QuickAdd)
										.attrs({
											type: "text",
											value: model.draft,
											placeholder: t(h, "board.titleThenEnter"),
											"aria-label": t(h, "board.createInLabel", { create: (props.create ?? t(h, "board.new")), label: group.label }),
											enterkeyhint: "done",
											...sx(styles.quickAddInput),
										})
										.on("input", ({ value }) => BoardMessage.UpdatedQuickAdd({ text: value }))
										.on("keydown", ({ key }) => (key === "Escape" ? BoardMessage.PressedQuickAddKey({ key }) : undefined))
										.on("blur", BoardMessage.BlurredQuickAdd()),
								)
						return drop()
							.attrs({ "aria-labelledby": headingId, ...sx(styles.column, props.columnWidth === "narrow" && styles.columnNarrow, over && styles.columnOver) })
							.children(
								h.header.attrs(sx(styles.header)).children(
									group.glyph !== undefined && GlyphView(h, group.glyph),
									h.h3.attrs({ id: headingId, ...sx(styles.headerLabel) }).children(group.label),
									h.span
										.attrs({ "aria-label": cardsLabel, ...sx(styles.count, overLimit && styles.countOver) })
										.children(limit === undefined ? String(items.length) : `${items.length} / ${limit}`),
									totalField !== undefined &&
										h.span
											.attrs({ "aria-label": `${totalField.label} ${formatValue(totalField, sumOf(items, totalField.key), localeOf(h, props.locale))}`, ...sx(styles.total) })
											.children(shortTotal(totalField, sumOf(items, totalField.key), localeOf(h, props.locale))),
									h.span.attrs(sx(styles.headerTools)).children(
										h.button
											.attrs({
												type: "button",
												"aria-expanded": "true",
												"aria-label": t(h, "board.hideLabel", { label: group.label }),
												title: t(h, "board.foldColumn"),
												...sx(styles.add, styles.fold),
											})
											.on("click", BoardMessage.ToggledColumn({ group: group.value }))
											.children(h.span.attrs({ "aria-hidden": "true" }).children("⇤")),
										canAdd &&
											h.button
												.attrs({
													type: "button",
													"aria-label": t(h, "board.createInLabel", { create: props.create, label: group.label }),
													title: props.create,
													...sx(styles.add),
												})
												.on("click", BoardMessage.ClickedCreate({ group: group.value }))
												.children("+"),
									),
								),
								composer,
								items.length === 0
									? composer !== false
										? null
										: canAdd
											? h.button
													.attrs({ type: "button", ...sx(styles.empty, styles.emptyAdd) })
													.on("click", BoardMessage.ClickedCreate({ group: group.value }))
													.attrs({ "aria-label": t(h, "board.createInLabel", { create: props.create, label: group.label }) })
												.children(h.span.attrs({ "aria-hidden": "true" }).children("+"), props.create!)
											: h.div.attrs(sx(styles.empty)).children(draggable ? t(h, "board.dropACardHere") : t(h, "board.noCards"))
									: VirtualList(h, {
											key: group.value || ":none",
											props: scrollTo === undefined ? sized : { ...sized, scrollTo },
											view: (virtualList) =>
												virtualList
													.viewport(h.div)
													.attrs(sx(styles.viewport))
													.children(
														virtualList
															.list(h.div)
															.attrs({ role: "list", "aria-labelledby": headingId, ...sx(styles.list, compact && styles.listCompact) })
															.children(
																...virtualList.items.map((index) => {
																	const item = items[index]!
																	const showLine = over && model.over?.before === item.id
																	return virtualList
																		.item({ element: h.div.key(item.id), index })
																		.attrs({ role: "listitem", ...sx(styles.slot) })
																		.dropTarget({ accepts: [DRAG_TYPE], dropEffect: "move" })
																		.on("dragover", ({ y, height }) =>
																			BoardMessage.DraggedOver({ group: group.value, item: item.id, below: y > height / 2 }),
																		)
																		.on("drop", ({ data, y, height }) =>
																			data[DRAG_TYPE] === undefined
																				? undefined
																				: BoardMessage.DroppedCard({
																						item: data[DRAG_TYPE],
																						group: group.value,
																						on: item.id,
																						below: y > height / 2,
																					}),
																		)
																		.children(showLine && h.div.attrs(sx(styles.indicator)), cardView(item, column))
																}),
															),
														over &&
															props.reorderable === true &&
															model.over?.before === null &&
															h.div.attrs(sx(styles.indicator, styles.indicatorEnd)),
													),
										}),
							)
					}

					return h.div.attrs(sx(styles.menuHost)).children(
						// with no card to show, the caller's own empty state, when it passes `slots.empty`, replaces the columns
						layout.order.length === 0 && h.div.attrs(sx(slot.box)).children(h.slots.empty),
						h.div.attrs(sx(slot.fallback)).children(h.div
							.attrs({ role: "group", "aria-label": props.label, "data-board": "", ...sx(styles.board, compact && styles.boardCompact) })
							.on(
								"keydown",
								({ key, shift, alt, ctrl, meta, editable }) =>
									!editable && (HANDLED.has(key) || collectionKeys(boardShortcuts(props)).has(key))
										? BoardMessage.PressedKey({ key, shift, alt, mod: ctrl || meta })
										: undefined,
								{ preventDefault: true },
							)
							.on("dragend", BoardMessage.EndedDrag())
							.children(...layout.columns.map(columnView))),
						menu
							.positioner(h.div)
							.attrs(sx(styles.positioner))
							.children(
								menu
									.popup(h.div)
									.attrs(sx(motionStyles.popup, styles.menu))
									.children(
										menuOpen &&
											h.div
												.attrs(sx(styles.menuHead))
												.children(
													h.span.children(pickingField.label),
													h.span.children(pickingCount > 1 ? t(h, "board.pickingcountCards", { pickingCount }) : (pickingItem.prefix ?? "")),
												),
										menu.input(h.input).attrs({
											placeholder: pickingField === undefined ? "" : t(h, "board.changeLabel", { label: pickingField.label.toLowerCase() }),
											"aria-label": pickingField === undefined ? t(h, "board.filter") : t(h, "board.filterLabel", { label: pickingField.label.toLowerCase() }),
											...sx(styles.menuInput),
										}),
										menu
											.list(h.div)
											.attrs(sx(styles.menuList))
											.children(
												...menuItems.map((mi) => {
													const option = pickingField?.options?.find((o) => o.value === mi.value)
													const body = [
														option?.glyph !== undefined && GlyphView(h, option.glyph).attr("aria-hidden", "true"),
														h.span.attrs(sx(styles.menuItemText)).children(mi.label),
													]
													return pickingField !== undefined && picksMany(pickingField)
														? menu
																.checkboxItem({ element: h.div, value: mi.value })
																.attrs(sx(styles.menuItem))
																.children(
																	h.span
																		.attrs(sx(styles.menuCheck))
																		.children(
																			menu
																				.checkboxItemIndicator({ element: h.span, value: mi.value, keepMounted: false })
																				?.children("✓"),
																		),
																	...body,
																)
														: menu
																.item({ element: h.div, value: mi.value })
																.attrs({ ...sx(styles.menuItem), "aria-current": mi.checked === true ? "true" : undefined })
																.children(
																	...body,
																	mi.checked === true &&
																		h.span.attrs({ ...sx(styles.menuCheck), "aria-hidden": "true" }).children("✓"),
																)
												}),
												menu.empty(h.div)?.attrs(sx(styles.menuEmpty)).children(t(h, "board.noMatches")),
											),
									),
							),
					)
				},
			}),
			Peek(h, {
				record: peeked,
				fields: visibleFields(props.fields, view),
				shown: (record, key) => shownValue(model, props, record, key),
				...(peeked === undefined
					? {}
					: { position: { index: layout.order.indexOf(peeked.id), count: layout.order.length } }),
				locale: localeOf(h, props.locale),
				onClose: BoardMessage.ClosedPeek(),
				onOpen: BoardMessage.OpenedPeekRecord(),
				onStep: (by) => BoardMessage.SteppedPeek({ by }),
			}),
		)
	},
})

/** For tests and apps: the card ids per column, as the board shows them. */
export const boardColumns = (model: BoardModel, props: BoardProps) =>
	layoutOf(model, props).columns.map((c) => ({ value: c.group.value, items: c.items.map((i) => i.id) }))
