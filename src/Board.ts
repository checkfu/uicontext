import { Component, Mount, UiSchema } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import { Menu, VirtualList, VirtualListScrollTo } from "effect/ui/kit"
import * as stylex from "@stylexjs/stylex"
import { Effect, Schema, Stream } from "effect"
import * as Agent from "./agent/Agent.ts"
import {
	Item,
	Property,
	Value,
	viewOf,
	visibleFields,
} from "./domain/Record.ts"
import { GlyphView } from "./Glyph.ts"
import { type Style, sx, visuallyHidden } from "./Sx.ts"
import { formatCount, formatNumber } from "./domain/Format.ts"
import { motionStyles } from "./Motion.ts"
import { dragSort, dragSortAttrs } from "./DragSort.ts"
import { Kbd } from "./Kbd.ts"
import { ToastProvider } from "./Toast.ts"
import { boardCard, boardVars } from "./board.stylex.ts"
import { slot } from "./Slot.ts"
import { tint } from "./tints.stylex.ts"
import { color, corner, density, elevation, font, leading, motion, space, stroke, weight } from "./tokens.stylex.ts"
import { CellHint, cellHintHost, cellHintId } from "./CellHint.ts"
import { buttonStyle } from "./Button.ts"
import { Peek } from "./Peek.ts"
import { SelectionBar } from "./SelectionBar.ts"
import { ChoicePicker, type ChoicePickerItem, choicePickerStyle, digitPick, NEW_CHOICE, newChoiceItem } from "./ChoicePicker.ts"
import { ContextMenu, type ContextMenuArea, contextMenuClosed, ContextMenuState } from "./ContextMenu.ts"
import { MenuEvents } from "./Menu.core.ts"
import { Menu as ActionMenu } from "./Menu.ts"
import { choiceEdits, recordMenuEntries, recordMenuPick } from "./RecordMenu.core.ts"
import {
	BusyMark,
	CellMarks,
	choicesOf,
	Edit,
	editorOf,
	formatValue,
	groupValue,
	invalidValue,
	isEmpty,
	picksMany,
	prunePending,
	refusals,
	sameValue,
	shownEdit,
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

import {
	type BoardColumn as Column,
	type BoardLayout as Layout,
	type BoardCardProperty,
	BoardEvents,
	boardGroupBy,
	BoardProps,
	columnMenuEntries,
	columnMenuPick,
	heldPlacements,
	hiddenColumnsOf,
	layoutOf,
	lockedReason,
	planMove,
	shortTotal,
	shownValue,
	sortedDrop,
	sumOf,
	unfilteredBoard,
} from "./Board.core.ts"
import { tabStopOf } from "./TabStop.ts"

export { BoardCardProperty, BoardEvents, boardGroupBy, BoardProps, sortedDrop } from "./Board.core.ts"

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

export const BoardModel = /* @__PURE__ */ Schema.Struct({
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
	/** the column under a dragged card that sorts it in itself: its hint shows */
	sortedOver: Schema.NullOr(Schema.String),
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
	/** the right-click menu: open, and on which card */
	cardMenu: ContextMenuState,
})
export type BoardModel = typeof BoardModel.Type

export const BoardMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	FocusedCard: { item: Schema.String },
	PressedKey: { key: Schema.String, shift: Schema.Boolean, alt: Schema.Boolean, mod: Schema.Boolean },
	ClickedCard: { item: Schema.String, shift: Schema.Boolean, mod: Schema.Boolean },
	ClickedPeek: { item: Schema.String },
	/** the pointer came onto a card while the peek card is open: it shows that card */
	HoveredCard: { item: Schema.String },
	ActivatedCard: { item: Schema.String },
	MovedCard: { item: Schema.String, to: Schema.String, before: Schema.optional(Schema.NullOr(Schema.String)) },
	CommittedEdit: { item: Schema.String, key: Schema.String, value: Value },
	RequestedSelection: { items: Schema.Array(Schema.String) },
	ClickedClearSelection: {},
	ClickedAction: { action: Schema.String },
	ClickedCreate: { group: Schema.String },
	/** "Clear filters" under a board the filter thins out */
	ClickedClearFilters: {},
	ToggledColumn: { group: Schema.String },
	UpdatedQuickAdd: { text: Schema.String },
	SubmittedQuickAdd: {},
	PressedQuickAddKey: { key: Schema.String },
	BlurredQuickAdd: {},
	ClickedDismissRefusal: { request: Schema.String },
	StartedDrag: { item: Schema.String },
	EndedDrag: {},
	DroppedCard: { item: Schema.String, group: Schema.String, on: Schema.NullOr(Schema.String), below: Schema.Boolean },
	/** dropped in a sorted column without choosing a place: only its column changes */
	DroppedCardInOrder: { item: Schema.String, group: Schema.String },
	DraggedOverSortedColumn: { group: Schema.NullOr(Schema.String) },
	PickedShortcutMenuChoice: { value: Schema.String, checked: Schema.optional(Schema.Boolean) },
	RequestedCloseShortcutMenu: {},
	RequestedQueryShortcutMenu: { query: Schema.String },
	ClosedPeek: {},
	SteppedPeek: { by: Schema.Literals([1, -1]) },
	OpenedPeekRecord: {},
	/** the right-click menu asks to open, close or show a submenu */
	ChangedCardMenu: { menu: ContextMenuState },
	/** a pick in the right-click menu opened on `item` */
	PickedCardMenu: { item: Schema.String, event: MenuEvents },
	PickedColumnMenu: { group: Schema.String, event: MenuEvents },
	/** a column in the hidden-columns rail was pressed: ask to show it */
	ClickedHiddenColumn: { group: Schema.String },
	RefusedEdits: { requests: Schema.Array(Schema.String) },
	CompletedFocus: { found: Schema.Boolean, item: Schema.String, retry: Schema.Number },
	CompletedWaitForPaint: { item: Schema.String, retry: Schema.Number },
})
export type BoardMessage = typeof BoardMessage.Type

const NONE = ":none"

// --- layout ----------------------------------------------------------------------------------------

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
const pickerItems = (field: Property, value: Value): ReadonlyArray<ChoicePickerItem> => {
	const items = choiceItems(field, value, NONE)
	const glyphs = new Map(choicesOf(field).map((o) => [o.value, o.glyph]))
	// "No …" leads, as the digit 0, when the field names its empty value
	return items.filter((i) => i.value !== NONE || field.empty !== undefined).map((i) => ({ ...i, glyph: glyphs.get(i.value) }))
}

// --- commands ----------------------------------------------------------------------------------------

const Card = /* @__PURE__ */ Html.ref("Board.card", "div")
const QuickAdd = /* @__PURE__ */ Html.ref("Board.quickAdd", "input")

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
const FollowFocus = /* @__PURE__ */ Mount.make(
	"Board.FollowFocus",
	{ args: { want: Schema.Boolean } },
	(node: HTMLElement, { want }, changes) =>
		Effect.sync(() => follow(node, want)).pipe(
			Effect.andThen(Stream.runForEach(changes, (next) => Effect.sync(() => follow(node, next.want)))),
			Effect.as(Component.noop),
		),
)

/** A card dragged by pointer: picked up, dropped in a column (and a place in it), or put back. */
const BoardDrag = dragSort("Board.Drag", (event) =>
	event.phase === "start"
		? BoardMessage.StartedDrag({ item: event.item })
		: event.phase === "drop"
			? event.sorted === true
				? BoardMessage.DroppedCardInOrder({ item: event.item, group: event.zone })
				: BoardMessage.DroppedCard({ item: event.item, group: event.zone, on: event.before, below: false })
			: event.phase === "cancel"
				? BoardMessage.EndedDrag()
				: event.phase === "sorted"
					? BoardMessage.DraggedOverSortedColumn({ group: event.zone })
					: undefined,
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
			description: "Peek at a card: its fields in a card over the board (or a side sheet), without leaving it",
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
	notice: { color: color.danger, fontSize: font.sm },
	// under the columns: what the filter hides and Clear filters
	hiddenFooter: {
		display: "flex",
		flexShrink: 0,
		alignItems: "center",
		flexWrap: "wrap",
		gap: space.sm,
		minHeight: density.row,
		paddingInline: space.lg,
		borderTopWidth: stroke.hairline,
		borderTopStyle: "solid",
		borderTopColor: color.line,
		color: color.muted,
		fontSize: font.sm,
		fontVariantNumeric: "tabular-nums",
	},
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
	// the hidden columns, after the last one
	rail: {
		display: "flex",
		flexDirection: "column",
		gap: space.xxs,
		flexShrink: 0,
		width: { default: 200, [NARROW]: "calc(100cqi - 56px)" },
		scrollSnapAlign: "start",
		paddingTop: space.xs,
	},
	railTitle: { margin: 0, paddingInline: space.sm, paddingBottom: space.xs, fontSize: font.sm, fontWeight: weight.medium, color: color.muted },
	railItem: {
		display: "flex",
		alignItems: "center",
		gap: space.sm,
		minHeight: density.navRow,
		paddingInline: space.sm,
		borderWidth: 0,
		borderRadius: corner.control,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.sm,
		textAlign: "start",
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: { default: null, ":focus-visible": `calc(-1 * ${stroke.focus})` },
	},
	railLabel: { flexGrow: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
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
	// the column a dragged card is over
	columnOver: {
		backgroundColor: { default: null, ":is([data-drag-over])": color.hover },
		boxShadow: { default: null, ":is([data-drag-over])": `inset 0 0 0 ${stroke.hairline} ${color.lineStrong}` },
	},
	// a sorted column a card is dragged over: it says where the card will land
	columnSorted: { position: "relative" },
	sortedHint: {
		position: "absolute",
		inset: 0,
		zIndex: 1,
		display: "flex",
		flexDirection: "column",
		alignItems: "center",
		// near the top, clear of the card under the pointer in most drags
		justifyContent: "flex-start",
		gap: space.xs,
		padding: space.xl,
		paddingBlockStart: `calc(${density.header} + ${space.xl})`,
		borderRadius: "inherit",
		textAlign: "center",
		color: color.muted,
		fontSize: font.sm,
		backgroundColor: `color-mix(in srgb, ${color.panel} 92%, transparent)`,
		boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.lineStrong}`,
		pointerEvents: "none",
		opacity: { default: 1, "@starting-style": 0 },
		transitionProperty: "opacity",
		transitionDuration: motion.base,
		transitionTimingFunction: motion.ease,
	},
	sortedTitle: { color: color.fg, fontSize: font.base, fontWeight: weight.medium },
	sortedKeys: { display: "inline-flex", alignItems: "center", gap: space.xs },
	header: {
		display: "flex",
		alignItems: "center",
		gap: space.sm,
		height: `calc(${density.header} - 12px)`,
		flexShrink: 0,
		paddingInlineStart: space.lg,
		paddingInlineEnd: space.sm,
		fontSize: font.sm,
		fontWeight: weight.medium,
	},
	headerLabel: {
		margin: 0,
		fontSize: "inherit",
		fontWeight: weight.medium,
		overflow: "hidden",
		textOverflow: "ellipsis",
		whiteSpace: "nowrap",
	},
	count: { color: color.faint, fontWeight: weight.regular, fontVariantNumeric: "tabular-nums", flexShrink: 0 },
	total: { color: color.muted, fontWeight: weight.medium, fontVariantNumeric: "tabular-nums", flexShrink: 0, whiteSpace: "nowrap" },
	countOver: {
		paddingInline: space.xs,
		borderRadius: corner.tag,
		backgroundColor: tint.warningSoft,
		color: color.fg,
		fontWeight: weight.medium,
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
		fontWeight: weight.medium,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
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
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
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
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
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
		lineHeight: leading.solid,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	viewport: {
		flexGrow: 1,
		minHeight: 0,
		overflowY: "auto",
		overscrollBehavior: "contain",
		paddingInline: space.sm,
		paddingBottom: space.sm,
		// room above the first card for its focus ring, which the scrolling column would clip
		paddingBlockStart: space.xs,
		marginBlockStart: `calc(-1 * ${space.xs})`,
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
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
		// hover colors arrive at once and linger as they leave, like every highlight; a drag's fade and
		// lift keep their own pace
		transitionProperty: "border-color, background-color, opacity, box-shadow",
		transitionDuration: {
			default: `${motion.hover}, ${motion.hover}, ${motion.fast}, ${motion.fast}`,
			":hover": { default: null, "@media (hover: hover) and (pointer: fine)": `0s, 0s, ${motion.fast}, ${motion.fast}` },
		},
		transitionTimingFunction: motion.ease,
	},
	cardCompact: { gap: space.sm, padding: space.md },
	cardPeeked: { boxShadow: `0 0 0 ${stroke.focus} ${color.focusRing}` },
	cardMenuOpen: { backgroundColor: color.hover },
	// selected like a list's rows: the accent's wash over the card, a step stronger on hover
	cardSelected: {
		borderColor: { default: tint.accentEdge, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": tint.accentEdge } },
		backgroundColor: {
			default: `color-mix(in srgb, ${color.accent} 8%, ${boardCard.background})`,
			":hover": { default: null, "@media (hover: hover) and (pointer: fine)": `color-mix(in srgb, ${color.accent} 14%, ${boardCard.background})` },
		},
	},
	// a finger resting on a card picks it up rather than selecting its text
	cardMovable: { userSelect: { default: null, "@media (pointer: coarse)": "none" }, WebkitTouchCallout: "none" },
	cardPending: { opacity: 0.75 },
	cardRefused: { borderColor: { default: color.danger, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.danger } } },
	cardLocked: { cursor: "not-allowed" },
	cardAttention: { backgroundColor: `color-mix(in srgb, ${color.warning} 4%, ${boardCard.background})` },
	// clears the peek button, which grows to a 40px target on touch; left out when it would be empty
	top: { display: "flex", alignItems: "center", gap: space.sm, minHeight: 18, paddingInlineEnd: { default: space.xxl, "@media (pointer: coarse)": 40 } },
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
		fontSize: font.xxs,
		fontWeight: weight.bold,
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
		lineHeight: leading.solid,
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
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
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
		// a record's title is one size on every surface that draws it: the list's row, the inbox's row, the table's cell
		fontSize: font.base,
		fontWeight: weight.medium,
		lineHeight: leading.body,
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
		// the list's chip, at the list's height and text size
		height: `calc(${density.control} - 8px)`,
		boxSizing: "border-box",
		paddingInline: { default: space.sm, ":has(> [data-tone])": 0 },
		borderRadius: corner.pill,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: { default: color.line, ":has(> [data-tone])": "transparent" },
		color: color.muted,
		fontSize: font.sm,
		fontWeight: weight.medium,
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
		lineHeight: leading.label,
	},
	dismiss: {
		marginInlineStart: "auto",
		borderWidth: 0,
		padding: 0,
		backgroundColor: "transparent",
		color: "inherit",
		cursor: "pointer",
		fontSize: font.sm,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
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
	menuHead: {
		display: "flex",
		alignItems: "center",
		justifyContent: "space-between",
		gap: space.sm,
		paddingInline: space.lg,
		paddingTop: space.sm,
		color: color.faint,
		fontSize: font.xs,
		fontWeight: weight.medium,
	},
})

// --- the component ---------------------------------------------------------------------------------------

const HANDLED = new Set(["ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight", "Home", "End", "Enter", "Escape", "a", "A"])

export const Board = /* @__PURE__ */ Html.component({
	name: "Board",
	props: BoardProps,
	model: BoardModel,
	message: BoardMessage,
	events: BoardEvents,
	reads: { locale: localeSource, toast: { provider: ToastProvider, optional: true }, direction },
	slots: ["empty"],
	restore: (model) => ({
		...model,
		nonce: makeRequestNonce(),
		dragging: null,
		sortedOver: null,
		scroll: null,
		picking: null,
		query: "",
		adding: null,
		draft: "",
		cardMenu: contextMenuClosed,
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
		sortedOver: null,
		scroll: null,
		said: "",
		following: null,
		peek: null,
		picking: null,
		query: "",
		collapsed: [],
		adding: null,
		draft: "",
		cardMenu: contextMenuClosed,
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
		const placed = heldPlacements(model, props, layout)
		const columnOf = (itemId: string) => layout.columns[layout.at.get(itemId)?.[0] ?? 0]?.group.value ?? ""
		const scrollTo = (itemId: string) => ({
			group: columnOf(itemId),
			to: { target: { _tag: "Key" as const, key: itemId }, align: "nearest" as const, id: model.seq },
		})

		/** asks to move a card to a column (and a place in it) */
		const move = (itemId: string, to: string, before: string | null | undefined, follow = false) => {
			const plan = planMove({ pending, placed }, props, layout, { item: itemId, to, before, request: `${model.nonce}.${model.seq}` })
			if (plan._tag === "None") return $.evolve({ dragging: null, sortedOver: null })
			// a card dropped among others sorted by a choice takes its neighbours' (a priority), so it stays put
			const base = $.evolve({ dragging: null, sortedOver: null })
			const sorted = (step: typeof base) => plan.sorted.reduce((s, edit) => s.emit(BoardEvents.RequestedEdit(edit)), step)
			if (plan._tag === "Reorder") {
				const step = sorted(
					$.evolve({
						dragging: null, sortedOver: null,
						placed: plan.placed,
						said: plan.said,
						following: follow ? itemId : model.following,
						seq: model.seq + 1,
						pending: [...pending, ...plan.sorted],
					}).emit(BoardEvents.RequestedReorder({ item: itemId, before: plan.before })),
				)
				return follow ? step.run(focusCard(itemId)) : step
			}
			let step = sorted($.evolve({
				dragging: null, sortedOver: null,
				placed: plan.placed,
				seq: model.seq + 1,
				pending: [...pending, plan.edit, ...plan.sorted],
				said: plan.said,
			}).emit(BoardEvents.RequestedEdit(plan.edit)))
			if (plan.before !== undefined) step = step.emit(BoardEvents.RequestedReorder({ item: itemId, before: plan.before }))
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

		const card = props.peek !== "sheet"
		const focusOn = (item: Item) =>
			// the peek card follows focus while it's open
			$.evolve({ focus: item.id, following: null, scroll: scrollTo(item.id), seq: model.seq + 1, ...(card && model.peek !== null ? { peek: item.id } : {}) }).run(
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
			if (value === NEW_CHOICE) {
				// the typed name, as a new choice for the cards: the app adds it and gives it to them
				const label = model.query.trim()
				if (label === "") return $.model
				const ask = BoardEvents.RequestedNewChoice({ key: field.key, label, items: targets })
				return many ? $.evolve({ query: "" }).emit(ask) : $.evolve({ picking: null, query: "", focus: picking.item }).emit(ask).run(focusCard(picking.item))
			}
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
							// Space on the card the peek card shows puts it away
							return card && model.peek === item.id ? $.evolve({ peek: null }) : $.evolve({ peek: item.id, focus: item.id, picking: null })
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
						// the peek card goes first, then the selection
						if (card && model.peek !== null) return $.evolve({ peek: null })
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
				card && model.peek === item
					? $.evolve({ peek: null })
					: layout.byId.has(item) ? $.evolve({ peek: item, focus: item, picking: null, query: "" }) : $.model,
			HoveredCard: ({ item }) => (card && model.peek !== null && model.peek !== item && layout.byId.has(item) ? $.evolve({ peek: item }) : $.model),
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
			ClickedClearFilters: () => $.emit(BoardEvents.RequestedView({ view: unfilteredBoard(props) })),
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
			StartedDrag: ({ item }) => $.evolve({ dragging: item, focus: item, sortedOver: null }),
			EndedDrag: () =>
				model.dragging === null && model.sortedOver === null ? $.model : $.evolve({ dragging: null, sortedOver: null }),
			DraggedOverSortedColumn: ({ group }) => (model.dragging === null || group === model.sortedOver ? $.model : $.evolve({ sortedOver: group })),
			DroppedCardInOrder: ({ item, group }) => move(item, group, undefined),
			DroppedCard: ({ item, group, on, below }) => {
				if (item === on) return $.evolve({ dragging: null, sortedOver: null })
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
			RequestedQueryShortcutMenu: ({ query }) => {
				// a digit typed into the empty search picks that choice: 1 is the first, 0 the empty one
				const field = model.picking === null ? undefined : props.fields.find((f) => f.key === model.picking!.key)
				const card = model.picking === null ? undefined : layout.byId.get(model.picking.item)
				const value = field === undefined || card === undefined ? undefined : digitPick(pickerItems(field, shownValue(model, props, card, field.key)), NONE, model.query, query)
				return value === undefined ? $.evolve({ query }) : applyPick(value, undefined)
			},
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
			ChangedCardMenu: ({ menu }) => $.evolve({ cardMenu: menu }),
			PickedColumnMenu: ({ group, event }) => {
				const pick = columnMenuPick(props, event)
				if (pick === null) return $.model
				switch (pick._tag) {
					case "Collapse":
						return $.evolve({ collapsed: model.collapsed.includes(group) ? model.collapsed : [...model.collapsed, group] })
					case "Hide":
						return $.emit(BoardEvents.RequestedColumnVisibility({ group, hidden: true }))
					case "View":
						return $.emit(BoardEvents.RequestedView({ view: pick.view }))
				}
			},
			ClickedHiddenColumn: ({ group }) => $.emit(BoardEvents.RequestedColumnVisibility({ group, hidden: false })),
			PickedCardMenu: ({ item, event }) => {
				const cards = shortcutTargets(item, visibleSelection(model, layout)).flatMap((id) => layout.byId.get(id) ?? [])
				const pick = recordMenuPick(event)
				// a choice from a field that holds one, or an action, is done; ticking labels goes on
				const done = pick._tag === "Action" || pick.checked === undefined ? { cardMenu: contextMenuClosed } : {}
				if (pick._tag === "Action") {
					return cards.length === 0 ? $.evolve(done) : $.evolve(done).emit(BoardEvents.RequestedAction({ action: pick.action, items: cards.map((c) => c.id) }))
				}
				const field = props.fields.find((f) => f.key === pick.key)
				if (field === undefined) return $.evolve(done)
				const values = new Map(choiceEdits(field, cards, (card, key) => shownValue(model, props, card, key), pick).map((e) => [e.item, e.value]))
				const { seq, edits } = editMany([...values.keys()], field.key, (card) => values.get(card.id) ?? null)
				return edits.reduce((step, edit) => step.emit(BoardEvents.RequestedEdit(edit)), $.evolve({ ...done, seq, pending: [...pending, ...edits] }))
			},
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
		// sorted by a field: a card from another column lands in order, or where the person puts it
		// while holding mod (when the field is one a drop can rewrite)
		const sorting = sortedDrop(props)
		const ordered = props.reorderable === true && (sorting === undefined || sorting.placeable)
		const sortedKind = sorting === undefined ? undefined : sorting.placeable ? ("hold" as const) : ("fixed" as const)
		const hintId = h.id("hint")
		const pickerTriggerId = h.id("picker")
		const pickingField = model.picking === null ? undefined : props.fields.find((f) => f.key === model.picking!.key)
		const pickingItem = model.picking === null ? undefined : layout.byId.get(model.picking.item)
		const menuOpen = pickingField !== undefined && pickingItem !== undefined
		const pickingValue = menuOpen ? shownValue(model, props, pickingItem, pickingField.key) : null
		const menuItems = menuOpen ? [...pickerItems(pickingField, pickingValue), ...newChoiceItem(pickingField, model.query)] : []
		const pickingCount =
			model.picking === null ? 0 : shortcutTargets(model.picking.item, [...selected]).length
		const peeked = model.peek === null ? undefined : layout.byId.get(model.peek)
		// the right-click menu: each card's area is named by the card's id after this prefix
		const cardMenuPrefix = `${h.id("card-menu")}-`
		const boardKeyset = new Set([...HANDLED, ...collectionKeys(boardShortcuts(props))])
		const boardKeys = ({ key, shift, alt, ctrl, meta, editable }: { readonly key: string; readonly shift: boolean; readonly alt: boolean; readonly ctrl: boolean; readonly meta: boolean; readonly editable: boolean }) =>
			!editable && boardKeyset.has(key) ? BoardMessage.PressedKey({ key, shift, alt, mod: ctrl || meta }) : undefined
		const cardMenuItem = model.cardMenu.target?.startsWith(cardMenuPrefix) === true ? model.cardMenu.target.slice(cardMenuPrefix.length) : null
		const cardMenuEntries = props.menu === undefined
			? []
			: recordMenuEntries({
					fields: props.fields,
					shortcuts: usableShortcuts(props.shortcuts, props.fields),
					menu: props.menu,
					targets: cardMenuItem === null ? [] : shortcutTargets(cardMenuItem, [...selected]).flatMap((id) => layout.byId.get(id) ?? []),
					shown: (card, key) => shownValue(model, props, card, key),
				})

		const selection = [...selected].flatMap((id) => layout.byId.get(id) ?? [])
		const shortcuts = usableShortcuts(props.shortcuts, props.fields)
		const actionBar =
			selectable && selected.size > 0
				? SelectionBar(h, {
						label: t(h, "board.labelSelectedCards", { label: props.label }),
						count: t(h, "board.sizeSelected", { size: formatNumber(selected.size, localeOf(h, props.locale)) }),
						clear: { label: t(h, "board.clearSelection"), onClear: BoardMessage.ClickedClearSelection() },
						actions: (props.actions ?? []).map((a) => ({ key: a.id, label: a.label, tone: a.tone, onPress: BoardMessage.ClickedAction({ action: a.id }) })),
						...(props.menu === undefined || selection[0] === undefined
							? {}
							: {
									more: {
										label: t(h, "board.moreActions"),
										entries: recordMenuEntries({ fields: props.fields, shortcuts, menu: props.menu, targets: selection, shown: (card, key) => shownValue(model, props, card, key) }),
										onSelect: (event) => BoardMessage.PickedCardMenu({ item: selection[0]!.id, event }),
									},
								}),
					})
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
				.attrs({ "aria-live": "polite", ...sx(visuallyHidden) })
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
					const content = (area: ContextMenuArea | undefined) => {
					const cardView = (item: Item, column: Column, isFocus: boolean) => {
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
						const cardStyle: ReadonlyArray<Style> = [
							...cellHintHost,
							styles.card,
							compact && styles.cardCompact,
							isSelected && styles.cardSelected,
							item.attention && styles.cardAttention,
							model.peek === item.id && styles.cardPeeked,
							draggable && styles.cardMovable,
							moving._tag === "Pending" && styles.cardPending,
							cardRefusals.length > 0 && styles.cardRefused,
							locked !== undefined && draggable && styles.cardLocked,
							// the card a right-click menu is open on stays marked, with the selection it applies to
							model.cardMenu.open && !isSelected && cardMenuItem === item.id && styles.cardMenuOpen,
						]
						const base = h.div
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
								...(draggable ? dragSortAttrs.item(item.id, locked !== undefined) : {}),
								tabindex: isFocus ? "0" : "-1",
								...(area === undefined ? sx(cardStyle) : {}),
							})
						// one builder type either way, so the chained handlers below type against it
						// a card that opens the menu takes the board's keys too, or the menu's would swallow them
						const card = (area === undefined ? base : (area(base, `${cardMenuPrefix}${item.id}`, cardStyle) as typeof base).on("keydown", boardKeys, { preventDefault: true }))
							.on("focusin", BoardMessage.FocusedCard({ item: item.id }))
							// while the peek card is open, it shows the card the mouse comes onto
							.on("pointerenter", ({ pointerType }) => (props.peek !== "sheet" && model.peek !== null && pointerType === "mouse" ? BoardMessage.HoveredCard({ item: item.id }) : undefined))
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
						return card
					}

					const totalField = props.total === undefined ? undefined : props.fields.find((f) => f.key === props.total)
					const columnWords = {
						collapse: t(h, "board.collapseColumn"),
						hide: t(h, "board.hideColumn"),
						sortBy: t(h, "board.sortBy"),
						manual: t(h, "board.manualOrder"),
						ascending: t(h, "board.ascending"),
						descending: t(h, "board.descending"),
					}
					const columnView = (column: Column) => {
						const { group, items } = column
						const headingId = h.id("column", group.value)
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
								.attrs(draggable ? dragSortAttrs.zone(group.value, ordered, sortedKind) : {})
						// a folded column is a narrow strip that still takes drops; pressing it opens the column
						if (collapsed) {
							return drop()
								.attrs({ "aria-labelledby": headingId, ...sx(styles.column, props.columnWidth === "narrow" && styles.columnNarrow, styles.columnCollapsed, draggable && styles.columnOver) })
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
						const sortedHere = sorting !== undefined && model.dragging !== null && model.sortedOver === group.value
						// the place and the key split the sentence around the key's caps
						const [holdBefore, holdAfter] = t(h, "board.holdKeyToPlace", { key: "\u0000" }).split("\u0000")
						const sortedHint =
							sortedHere &&
							h.div.attrs({ "aria-hidden": "true", "data-sorted-hint": "", ...sx(styles.sortedHint) }).children(
								h.span.attrs(sx(styles.sortedTitle)).children(t(h, "board.sortedByLabel", { label: sorting.field.label })),
								sorting.placeable
									? h.span.attrs(sx(styles.sortedKeys)).children(holdBefore, Kbd(h, "mod"), holdAfter)
									: h.span.children(t(h, "board.landsInOrder")),
							)
						return drop()
							.attrs({ "aria-labelledby": headingId, ...sx(styles.column, props.columnWidth === "narrow" && styles.columnNarrow, draggable && styles.columnOver, sortedHere && styles.columnSorted) })
							.children(
								sortedHint,
								h.header.attrs(sx(styles.header)).children(
									group.glyph !== undefined && GlyphView(h, group.glyph),
									h.h3.attrs({ id: headingId, ...sx(styles.headerLabel) }).children(group.label),
									h.span
										.attrs({
											"aria-label": limit === undefined && column.total !== undefined
												? t(h, "board.shownOfTotal", { shown: formatNumber(items.length, localeOf(h, props.locale)), total: countLabel(h, column.total, "card", localeOf(h, props.locale)) })
												: cardsLabel,
											...sx(styles.count, overLimit && styles.countOver),
										})
										.children(
											limit !== undefined
												? `${items.length} / ${limit}`
												: column.total !== undefined
													? `${formatNumber(items.length, localeOf(h, props.locale))} / ${formatNumber(column.total, localeOf(h, props.locale))}`
													: String(items.length),
										),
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
										ActionMenu(h, {
											key: `column-menu-${group.value}`,
											props: {
												label: t(h, "board.columnOptions", { label: group.label }),
												iconOnly: true,
												size: "xs",
												emphasis: "ghost",
												align: "end",
												entries: columnMenuEntries(props, columnWords, { collapse: true }),
											},
											onEmit: {
												RequestedPick: (event) => BoardMessage.PickedColumnMenu({ group: group.value, event: MenuEvents.RequestedPick(event) }),
												RequestedToggle: (event) => BoardMessage.PickedColumnMenu({ group: group.value, event: MenuEvents.RequestedToggle(event) }),
												RequestedPickRadio: (event) => BoardMessage.PickedColumnMenu({ group: group.value, event: MenuEvents.RequestedPickRadio(event) }),
											},
										}),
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
											view: (virtualList) => {
												// one Tab stop on the board, in the column that has the current card
												const current = items.findIndex((i) => i.id === focusId)
												const tabStop = current < 0 ? -1 : tabStopOf(virtualList.items, current)
												return virtualList
													.viewport(h.div)
													.attrs(sx(styles.viewport))
													.children(
														virtualList
															.list(h.div)
															.attrs({ role: "list", "aria-labelledby": headingId, ...dragSortAttrs.list, ...sx(styles.list, compact && styles.listCompact) })
															.children(
																...virtualList.items.map((index) => {
																	const item = items[index]!
																	return virtualList
																		.item({ element: h.div.key(item.id), index })
																		.attrs({ role: "listitem", ...sx(styles.slot) })
																		.children(cardView(item, column, index === tabStop))
																}),
															),
													)
											},
										}),
							)
					}

					const hiddenColumns = hiddenColumnsOf(props)
					// the columns the app hides wait here, with their counts, to be shown again
					const rail =
						hiddenColumns.length > 0 &&
						h.aside.attrs({ "aria-labelledby": h.id("hidden-columns"), ...sx(styles.rail) }).children(
							h.h3.attrs({ id: h.id("hidden-columns"), ...sx(styles.railTitle) }).children(t(h, "board.hiddenColumns")),
							...hiddenColumns.map((group) =>
								h.button
									.key(group.value || ":none")
									.attrs({
										type: "button",
										"aria-label": t(h, "board.showLabelCountlabel", { label: group.label, countLabel: countLabel(h, group.items.length, "card", localeOf(h, props.locale)) }),
										...sx(styles.railItem),
									})
									.on("click", BoardMessage.ClickedHiddenColumn({ group: group.value }))
									.children(
										group.glyph !== undefined && GlyphView(h, group.glyph),
										h.span.attrs(sx(styles.railLabel)).children(group.label),
										h.span.attrs({ "aria-hidden": "true", ...sx(styles.count) }).children(String(group.items.length)),
									),
							),
						)
					const columns = h.div
							.attrs({ role: "group", "aria-label": props.label, "data-board": "", ...sx(styles.board, compact && styles.boardCompact) })
							.on("keydown", boardKeys, { preventDefault: true })
							.children(...layout.columns.map(columnView), rail)
					return h.div.attrs(sx(styles.menuHost)).children(
						// with no card to show, the caller's own empty state, when it passes `slots.empty`, replaces the columns
						layout.order.length === 0 && h.div.attrs(sx(slot.box)).children(h.slots.empty),
						h.div.attrs(sx(slot.fallback)).children(draggable ? columns.onMount(BoardDrag({})) : columns),
						menu
							.positioner(h.div)
							.attrs(sx(styles.positioner))
							.children(
								menu
									.popup(h.div)
									.attrs(sx(motionStyles.popup, choicePickerStyle.popup))
									.children(
										// several cards: the head says how many the pick changes
										menuOpen && pickingCount > 1 &&
											h.div
												.attrs(sx(styles.menuHead))
												.children(
													h.span.children(pickingField.label),
													h.span.children(t(h, "board.pickingcountCards", { pickingCount })),
												),
										...ChoicePicker(h, menu, {
											label: pickingField?.label ?? t(h, "board.filter"),
											placeholder: pickingField === undefined ? "" : t(h, "board.changeLabel", { label: pickingField.label.toLowerCase() }),
											shortcut: props.shortcuts?.find((sc) => sc.field === pickingField?.key)?.key,
											items: menuItems,
											none: NONE,
											multi: pickingField !== undefined && picksMany(pickingField),
											empty: t(h, "board.noMatches"),
										}),
									),
							),
					)
					}
					// with the app's `menu`, a right click (a long press by touch) on a card opens it; without, the browser's own
					return props.menu === undefined
						? content(undefined)
						: ContextMenu(h, {
								key: "card-menu",
								state: model.cardMenu,
								onStateChange: (cardMenu) => BoardMessage.ChangedCardMenu({ menu: cardMenu }),
								entries: cardMenuEntries,
								onSelect: (event) => (cardMenuItem === null ? undefined : BoardMessage.PickedCardMenu({ item: cardMenuItem, event })),
								view: (area) => content(area),
							})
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
				variant: props.peek ?? "card",
			}),
			// what the filter hides, and the way back: "8 issues hidden by filters · Clear filters"
			layout.hidden > 0 &&
				h.div.key("hidden").attrs(sx(styles.hiddenFooter)).children(
					h.span.children(
						t(h, "board.hiddenByFilters", {
							count: props.noun === undefined ? countLabel(h, layout.hidden, "card", localeOf(h, props.locale)) : formatCount(layout.hidden, props.noun.one, props.noun.other, localeOf(h, props.locale)),
						}),
					),
					h.button
						.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })) })
						.on("click", BoardMessage.ClickedClearFilters())
						.children(t(h, "board.clearFilters")),
				),
		)
	},
})

/** For tests and apps: the card ids per column, as the board shows them. */
export const boardColumns = (model: BoardModel, props: BoardProps) =>
	layoutOf(model, props).columns.map((c) => ({ value: c.group.value, items: c.items.map((i) => i.id) }))
