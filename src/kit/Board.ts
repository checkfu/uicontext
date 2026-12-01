import { Component, Mount, UiSchema } from "@effect/ui"
import { Html, HtmlCommand } from "@effect/ui/html"
import { VirtualList, VirtualListScrollTo } from "@effect/ui-kit"
import * as stylex from "@stylexjs/stylex"
import { Effect, Schema, Stream } from "effect"
import * as Agent from "../agent/Agent.ts"
import { buttonStyle } from "../Button.ts"
import { GlyphView } from "../Glyph.ts"
import { sx } from "../Sx.ts"
import { color, font, motion, radius, shadow, space } from "../tokens.stylex.ts"
import {
	BusyMark,
	CellMarks,
	Edit,
	formatValue,
	type Group,
	groupItems,
	groupValue,
	invalidValue,
	Item,
	ItemAction,
	isEmpty,
	Outcome,
	Property,
	prunePending,
	readValue,
	refusals,
	sameValue,
	shownEdit,
	Sort,
	sortItems,
	Value,
	ValueView,
} from "./Property.ts"
import { makeRequestNonce } from "./RequestNonce.ts"

// K-BOARD: columns by one property, a card per item. Dragging a card to another column is an edit
// of that property, sent as a request: the card lands in its new column at once, and a refusal
// sends it back and says why. Everything a drag does has a key: arrows move between cards and
// columns, Mod+Arrow moves the focused card to the next column, Alt+Arrow reorders it in its
// column, Enter opens it, x or Space selects it. Each column scrolls on its own and renders only
// the cards near its visible part.

/** A property shown on each card: after the title, or in the card's top corner (an avatar). */
export const BoardCardProperty = Schema.Struct({
	key: Schema.String,
	at: Schema.optional(Schema.Literals(["corner", "footer"])),
	/** only the value's glyph */
	compact: Schema.optional(Schema.Boolean),
})
export type BoardCardProperty = typeof BoardCardProperty.Type

export const BoardProps = Schema.Struct({
	/** the board's accessible name: "Issues" */
	label: Schema.String,
	/** this board's id for agents, unique on the page; `board:<label>` by default */
	agentId: Schema.optional(Schema.String),
	items: Schema.Array(Item),
	properties: Schema.Array(Property),
	/** the property whose choices are the columns, in their order */
	groupBy: Schema.String,
	/** what each card shows besides its title; the other properties, in the footer, by default */
	card: Schema.optional(Schema.Array(BoardCardProperty)),
	/** the order within a column; the items' own order when absent */
	sort: Schema.optional(Schema.NullOr(Sort)),
	/** cards can be put in order within a column (Alt+Arrow, or a drop between cards) */
	reorderable: Schema.optional(Schema.Boolean),
	/** show the column for items with no value ("No assignee") even when it has none; by default, when the property names its empty value */
	showEmptyGroup: Schema.optional(Schema.Boolean),
	/** columns to leave out, by value: "canceled" */
	hidden: Schema.optional(Schema.Array(Schema.String)),
	/** a "+" on each column header, emitting `RequestedCreate` with the column's value */
	create: Schema.optional(Schema.String),
	selectable: Schema.optional(Schema.Boolean),
	actions: Schema.optional(Schema.Array(ItemAction)),
	/** why cards can't be moved here: "You can view this board, not edit it" */
	readOnly: Schema.optional(Schema.String),
	loading: Schema.optional(Schema.Boolean),
	outcomes: Schema.optional(Schema.Array(Outcome)),
	notice: Schema.optional(Schema.NullOr(Schema.String)),
	locale: Schema.optional(Schema.String),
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
	/** where cards moved here sit until the app's order shows them there */
	placed: Schema.Array(Schema.Struct({ item: Schema.String, before: Schema.NullOr(Schema.String) })),
	dragging: Schema.NullOr(Schema.String),
	over: Schema.NullOr(DropAt),
	scroll: Schema.NullOr(Schema.Struct({ group: Schema.String, to: VirtualListScrollTo })),
	/** a sentence for screen readers about the last move */
	said: Schema.String,
	/** a card the keyboard moved: focus goes back to it if a refusal sends it to its old column */
	following: Schema.NullOr(Schema.String),
})
export type BoardModel = typeof BoardModel.Type

export const BoardMessage = UiSchema.TaggedEnum({
	FocusedCard: { item: Schema.String },
	PressedKey: { key: Schema.String, shift: Schema.Boolean, alt: Schema.Boolean, mod: Schema.Boolean },
	ClickedCard: { item: Schema.String, shift: Schema.Boolean, mod: Schema.Boolean },
	ActivatedCard: { item: Schema.String },
	MovedCard: { item: Schema.String, to: Schema.String, before: Schema.optional(Schema.NullOr(Schema.String)) },
	CommittedEdit: { item: Schema.String, key: Schema.String, value: Value },
	RequestedSelection: { items: Schema.Array(Schema.String) },
	ClickedClearSelection: {},
	ClickedAction: { action: Schema.String },
	ClickedCreate: { group: Schema.String },
	ClickedDismissRefusal: { request: Schema.String },
	StartedDrag: { item: Schema.String },
	EndedDrag: {},
	DraggedOver: { group: Schema.String, item: Schema.NullOr(Schema.String), below: Schema.Boolean },
	DroppedCard: { item: Schema.String, group: Schema.String, on: Schema.NullOr(Schema.String), below: Schema.Boolean },
	CompletedFocus: { found: Schema.Boolean, item: Schema.String, retry: Schema.Number },
	CompletedWaitForPaint: { item: Schema.String, retry: Schema.Number },
})
export type BoardMessage = typeof BoardMessage.Type

export const BoardEvents = UiSchema.TaggedEnum({
	/** a card's new value for a property (the column's, on a move); answer through `outcomes` */
	RequestedEdit: { request: Schema.String, item: Schema.String, key: Schema.String, value: Value },
	/** put `item` before `before` (or last when null) within its column */
	RequestedReorder: { item: Schema.String, before: Schema.NullOr(Schema.String) },
	RequestedOpen: { item: Schema.String },
	RequestedAction: { action: Schema.String, items: Schema.Array(Schema.String) },
	/** a new card in the column with this value ("" for the empty column) */
	RequestedCreate: { group: Schema.String },
	Selected: { items: Schema.Array(Schema.String) },
})
export type BoardEvents = typeof BoardEvents.Type

const DRAG_TYPE = "application/x-board-card"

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
	readonly property: Property | undefined
}

const shownValue = (model: BoardModel, props: BoardProps, item: Item, key: string): Value => {
	const shown = shownEdit(model.pending, props.outcomes, item, key)
	return shown._tag === "Pending" ? shown.value : readValue(item, key)
}

// Item identity owns the cache. Properties and outcomes are immutable inputs; the key covers grouping, ordering and tentative placement.
const layouts = new WeakMap<
	ReadonlyArray<Item>,
	{
		readonly key: string
		readonly properties: BoardProps["properties"]
		readonly outcomes: BoardProps["outcomes"]
		readonly layout: Layout
	}
>()

const layoutOf = (model: BoardModel, props: BoardProps): Layout => {
	const property = props.properties.find((p) => p.key === props.groupBy)
	const live = model.pending.filter((e) => e.key === props.groupBy)
	const cacheKey = JSON.stringify([
		props.sort,
		props.groupBy,
		props.hidden,
		props.showEmptyGroup,
		live,
		model.placed,
		props.locale,
	])
	const cached = layouts.get(props.items)
	if (cached !== undefined && cached.key === cacheKey && cached.properties === props.properties && cached.outcomes === props.outcomes) {
		return cached.layout
	}
	// a card asked to move sits in its new column until the app answers
	const shown =
		live.length === 0
			? props.items
			: props.items.map((item) => {
					const value = shownValue(model, props, item, props.groupBy)
					return sameValue(value, item.values[props.groupBy])
						? item
						: { ...item, values: { ...item.values, [props.groupBy]: value } }
				})
	const sorted = sortItems(shown, props.properties, props.sort, props.locale)
	const groups =
		property === undefined
			? []
			: groupItems(sorted, property, { all: true, locale: props.locale }).filter(
					(g) =>
						!(props.hidden ?? []).includes(g.value) &&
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
	const layout = { columns, byId: new Map(props.items.map((i) => [i.id, i])), at, property }
	layouts.set(props.items, { key: cacheKey, properties: props.properties, outcomes: props.outcomes, layout })
	return layout
}

/** Why a card can't move here, or undefined when it can. */
const lockedReason = (props: BoardProps, item: Item, key: string): string | undefined => {
	if (props.readOnly !== undefined) return props.readOnly
	const property = props.properties.find((p) => p.key === key)
	if (property === undefined) return `There's no property ${key}.`
	return item.locked ?? property.readOnly ?? item.cells?.[key]?.locked
}

const visibleSelection = (model: BoardModel, layout: Layout) => model.selected.filter((id) => layout.byId.has(id))

const titleOf = (item: Item) => (item.prefix === undefined ? item.title : `${item.prefix} ${item.title}`)

// --- commands ----------------------------------------------------------------------------------------

const Card = Html.ref("Board.card", "div")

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
			refused: Schema.Array(Schema.Struct({ item: Schema.String, key: Schema.String, message: Schema.String })),
			notice: Schema.NullOr(Schema.String),
			readOnly: Schema.NullOr(Schema.String),
		}),
		from: (model, props) => {
			const layout = layoutOf(model, props)
			return {
				groupBy: props.groupBy,
				columns: layout.columns.map(({ group, items }) => ({
					value: group.value,
					label: group.label,
					count: items.length,
					cards: items.slice(0, SNAPSHOT_CARDS).map((i) => ({ id: i.id, title: titleOf(i) })),
					more: Math.max(0, items.length - SNAPSHOT_CARDS),
				})),
				selected: visibleSelection(model, layout).slice(0, 50),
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
	choices: (_model, props) => props.items.map((i) => ({ value: i.id, label: titleOf(i) })),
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
				const item = props.items.find((i) => i.id === message.item)
				if (item === undefined) return `There's no card ${message.item}.`
				const locked = lockedReason(props, item, props.groupBy)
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
					props.items.find((i) => i.id === message.item),
					props.groupBy,
				)._tag !== "Pending",
		},
		CommittedEdit: {
			description: "Set one property of one card, as on its page: value as the property's kind, or null to clear",
			enabled: (_model, props) => props.readOnly === undefined,
			check: (_model, props, message: { readonly item: string; readonly key: string; readonly value: Value }) => {
				const item = props.items.find((i) => i.id === message.item)
				if (item === undefined) return `There's no card ${message.item}.`
				const locked = lockedReason(props, item, message.key)
				if (locked !== undefined) return locked
				return invalidValue(
					props.properties.find((p) => p.key === message.key)!,
					message.value,
				)
			},
			settled: (model, props, message: { readonly item: string; readonly key: string }) =>
				shownEdit(
					model.pending,
					props.outcomes,
					props.items.find((i) => i.id === message.item),
					message.key,
				)._tag !== "Pending",
		},
		ActivatedCard: {
			description: "Open a card",
			check: (_model, props, message: { readonly item: string }) =>
				props.items.some((i) => i.id === message.item) ? undefined : `There's no card ${message.item}.`,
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
	board: {
		display: "flex",
		alignItems: "stretch",
		gap: space.lg,
		flexGrow: 1,
		minHeight: 0,
		overflowX: "auto",
		padding: space.lg,
	},
	column: {
		display: "flex",
		flexDirection: "column",
		flexShrink: 0,
		width: 300,
		minHeight: 0,
		borderRadius: radius.lg,
		backgroundColor: color.raised,
		boxShadow: `inset 0 0 0 1px ${color.line}`,
		transitionProperty: "background-color, box-shadow",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
	},
	columnOver: {
		backgroundColor: color.hover,
		boxShadow: `inset 0 0 0 1px ${color.lineStrong}`,
	},
	header: {
		display: "flex",
		alignItems: "center",
		gap: space.sm,
		height: 40,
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
	count: { color: color.faint, fontWeight: 400, fontVariantNumeric: "tabular-nums" },
	add: {
		marginInlineStart: "auto",
		width: 28,
		height: 28,
		padding: 0,
		borderWidth: 0,
		borderRadius: radius.md,
		backgroundColor: { default: "transparent", ":hover": color.selected },
		color: { default: color.muted, ":hover": color.fg },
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
		paddingInline: space.sm,
		paddingBottom: space.sm,
		outline: { default: "none", ":focus": "2px solid transparent" },
	},
	list: { display: "flex", flexDirection: "column", gap: space.sm, margin: 0, padding: 0, listStyle: "none" },
	slot: { position: "relative" },
	card: {
		display: "flex",
		flexDirection: "column",
		gap: space.md,
		boxSizing: "border-box",
		padding: space.lg,
		borderRadius: radius.md,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: { default: color.line, ":hover": color.lineStrong },
		backgroundColor: color.overlay,
		boxShadow: shadow.sm,
		cursor: "default",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		outlineOffset: 1,
		transitionProperty: "border-color, opacity, box-shadow",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
	},
	cardSelected: {
		borderColor: { default: color.fg, ":hover": color.fg },
		boxShadow: `0 0 0 3px color-mix(in srgb, ${color.fg} 8%, transparent)`,
	},
	cardDragging: { opacity: 0.4 },
	cardPending: { opacity: 0.75 },
	cardRefused: { borderColor: { default: color.danger, ":hover": color.danger } },
	cardLocked: { cursor: "not-allowed" },
	cardAttention: { backgroundColor: `color-mix(in srgb, ${color.warning} 4%, ${color.overlay})` },
	top: { display: "flex", alignItems: "center", gap: space.sm, minHeight: 18 },
	prefix: { color: color.faint, fontSize: font.sm, fontVariantNumeric: "tabular-nums" },
	corner: { marginInlineStart: "auto", display: "flex", alignItems: "center", gap: space.xs },
	title: {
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
		borderRadius: radius.full,
		borderWidth: 1,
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
		borderRadius: radius.full,
		backgroundColor: color.accent,
		pointerEvents: "none",
	},
	indicatorEnd: { position: "relative", top: 0, marginTop: 2 },
	empty: {
		marginInline: space.xs,
		paddingBlock: space.xl,
		borderRadius: radius.md,
		borderWidth: 1,
		borderStyle: "dashed",
		borderColor: color.line,
		color: color.faint,
		fontSize: font.sm,
		textAlign: "center",
	},
	skeleton: { height: 72, borderRadius: radius.md, backgroundColor: color.hover, boxShadow: `inset 0 0 0 1px ${color.line}` },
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
	"Home",
	"End",
	"Enter",
	" ",
	"x",
	"a",
	"Escape",
])

export const Board = Html.component({
	name: "Board",
	props: BoardProps,
	model: BoardModel,
	message: BoardMessage,
	events: BoardEvents,
	restore: (model) => ({ ...model, nonce: makeRequestNonce(), dragging: null, over: null, scroll: null }),
}).make({
	init: () => ({
		nonce: makeRequestNonce(),
		seq: 0,
		focus: null,
		selected: [],
		anchor: null,
		pending: [],
		dismissed: [],
		placed: [],
		dragging: null,
		over: null,
		scroll: null,
		said: "",
		following: null,
	}),
	subscriptions: ($) => [BoardAgent($)],
	update: ($, message) => {
		const props = $.props
		const model = $.model
		const layout = layoutOf(model, props)
		const pending = prunePending(model.pending, props.items, props.outcomes, model.dismissed)
		// a placement holds until the app's order shows the card there, or the card's move settles
		const placed = model.placed.filter(({ item, before }) => {
			const card = layout.byId.get(item)
			if (card === undefined) return false
			const column = props.items.filter(
				(i) => groupValue(i.values[props.groupBy]) === groupValue(shownValue(model, props, card, props.groupBy)),
			)
			const at = column.findIndex((i) => i.id === item)
			const next = column[at + 1]?.id ?? null
			return next !== before
		})

		/** asks to move a card to a column (and a place in it) */
		const move = (itemId: string, to: string, before: string | null | undefined, follow = false) => {
			const item = layout.byId.get(itemId)
			const column = layout.columns.find((c) => c.group.value === to)
			if (item === undefined || column === undefined || lockedReason(props, item, props.groupBy) !== undefined) {
				return $.evolve({ dragging: null, over: null })
			}
			const current = shownValue(model, props, item, props.groupBy)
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
					said: `Moved ${titleOf(item)}.`,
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
				pending: [...pending, { request, item: itemId, key: props.groupBy, value }],
				said: `Moved ${titleOf(item)} to ${column.group.label}.`,
			}).emit(BoardEvents.RequestedEdit({ request, item: itemId, key: props.groupBy, value }))
			if (target !== undefined) step = step.emit(BoardEvents.RequestedReorder({ item: itemId, before: target }))
			// the keyboard's focus goes with the card into its new column
			return follow
				? step
						.evolve({
							focus: itemId,
							following: itemId,
							scroll: { group: to, to: { target: { _tag: "Key", key: itemId }, align: "nearest", id: model.seq } },
						})
						.run(focusCard(itemId))
				: step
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

		const focusOn = (item: Item) => {
			const group = layout.columns[layout.at.get(item.id)?.[0] ?? 0]?.group.value ?? ""
			return $.evolve({
				focus: item.id,
				following: null,
				scroll: { group, to: { target: { _tag: "Key", key: item.id }, align: "nearest", id: model.seq } },
				seq: model.seq + 1,
			}).run(focusCard(item.id))
		}

		return BoardMessage.match(message, {
			// the card being followed got focus once its move was answered: following ends. Other focus moves
			// (the move's own, the list's when a card leaves it) keep it, so a refused card takes focus back
			FocusedCard: ({ item }) =>
				item === model.following &&
				shownEdit(model.pending, props.outcomes, layout.byId.get(item), props.groupBy)._tag !== "Pending"
					? $.evolve({
							focus: item,
							following: null,
							scroll: {
								group: layout.columns[layout.at.get(item)?.[0] ?? 0]?.group.value ?? "",
								to: { target: { _tag: "Key", key: item }, align: "nearest", id: model.seq },
							},
							seq: model.seq + 1,
						})
					: model.focus === item
						? $.model
						: $.evolve({ focus: item }),
			PressedKey: ({ key, alt, mod }) => {
				const first = layout.columns.find((c) => c.items.length > 0)?.items[0]
				const focusId = model.focus !== null && layout.at.has(model.focus) ? model.focus : first?.id
				if (focusId === undefined) return $.model
				const [ci, ri] = layout.at.get(focusId)!
				const column = layout.columns[ci]!
				const item = column.items[ri]!
				if (mod && key === "a") {
					return props.selectable === false
						? $.model
						: changeSelection(
								props.items.map((i) => i.id),
								model.anchor,
							)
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
						const delta = key === "ArrowRight" ? 1 : -1
						if (mod) {
							const target = layout.columns[ci + delta]
							return target === undefined ? $.model : move(item.id, target.group.value, undefined, true)
						}
						// the nearest column with cards, at about the same height
						for (let c = ci + delta; c >= 0 && c < layout.columns.length; c += delta) {
							const cards = layout.columns[c]!.items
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
					case " ":
					case "x":
						return toggleOne(item.id)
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
			ActivatedCard: ({ item }) => (layout.byId.has(item) ? $.emit(BoardEvents.RequestedOpen({ item })) : $.model),
			MovedCard: ({ item, to, before }) => move(item, to, before),
			CommittedEdit: ({ item: itemId, key, value }) => {
				const item = layout.byId.get(itemId)
				const property = props.properties.find((p) => p.key === key)
				if (item === undefined || property === undefined || lockedReason(props, item, key) !== undefined) return $.model
				if (key === props.groupBy) return move(itemId, groupValue(value), undefined)
				if (invalidValue(property, value) !== undefined || sameValue(shownValue(model, props, item, key), value)) {
					return $.model
				}
				const request = `${model.nonce}.${model.seq}`
				return $.evolve({ seq: model.seq + 1, pending: [...pending, { request, item: itemId, key, value }] }).emit(
					BoardEvents.RequestedEdit({ request, item: itemId, key, value }),
				)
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
			ClickedCreate: ({ group }) =>
				props.create === undefined || props.readOnly !== undefined
					? $.model
					: $.emit(BoardEvents.RequestedCreate({ group })),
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
			CompletedFocus: ({ found, item, retry }) =>
				found || retry >= 3
					? $.model
					: $.run(HtmlCommand.waitForPaint(() => BoardMessage.CompletedWaitForPaint({ item, retry: retry + 1 }))),
			CompletedWaitForPaint: ({ item, retry }) => $.run(focusCard(item, retry)),
		})
	},
	view: (h, model) => {
		const props = h.props
		const layout = layoutOf(model, props)
		const selectable = props.selectable !== false
		const selected = new Set(visibleSelection(model, layout))
		const refused = refusals(model.pending, props.items, props.outcomes).filter(
			(r) => !model.dismissed.includes(r.request),
		)
		const focusId =
			model.focus !== null && layout.at.has(model.focus)
				? model.focus
				: layout.columns.find((c) => c.items.length > 0)?.items[0]?.id
		const cardProperties = (
			props.card ??
			props.properties.filter((p) => p.key !== props.groupBy).map((p): BoardCardProperty => ({ key: p.key }))
		).flatMap((c) => {
			const property = props.properties.find((p) => p.key === c.key)
			return property === undefined ? [] : [{ ...c, property }]
		})
		const draggable = props.readOnly === undefined && layout.property?.readOnly === undefined
		const hintId = h.id("hint")

		const actionBar =
			selectable && selected.size > 0
				? h.div.attrs({ role: "toolbar", "aria-label": `${props.label}: selected cards`, ...sx(styles.bar) }).children(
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
								.on("click", BoardMessage.ClickedAction({ action: a.id }))
								.children(a.label),
						),
						h.button
							.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })) })
							.on("click", BoardMessage.ClickedClearSelection())
							.children("Clear"),
					)
				: null
		const notice =
			props.notice !== null && props.notice !== undefined
				? h.div
						.attrs(sx(styles.bar))
						.children(h.span.attrs({ role: "status", ...sx(styles.notice) }).children(props.notice))
				: null

		const cardView = (item: Item, column: Column) => {
			const isFocus = item.id === focusId
			const isSelected = selected.has(item.id)
			const shown = shownEdit(model.pending, props.outcomes, item, props.groupBy)
			const pendingAny = model.pending.some(
				(e) => e.item === item.id && shownEdit(model.pending, props.outcomes, item, e.key)._tag === "Pending",
			)
			const cardRefusals = refused.filter((r) => r.item === item.id)
			const locked = lockedReason(props, item, props.groupBy)
			const valueOf = (key: string) => shownValue(model, props, item, key)
			const corner = cardProperties.filter((c) => c.at === "corner")
			const footer = cardProperties.filter((c) => c.at !== "corner" && !isEmpty(valueOf(c.key)))
			const described = [
				column.group.label,
				...cardProperties.flatMap((c) => {
					const text = formatValue(c.property, valueOf(c.key), props.locale)
					return text === "" ? [] : [`${c.property.label}: ${text}`]
				}),
			].join(". ")
			const card = h.div
				.ref(Card.at(item.id))
				.onMount(FollowFocus({ want: model.following === item.id }))
				.attrs({
					role: "article",
					"aria-roledescription": "card",
					"aria-label": titleOf(item),
					"aria-description": described,
					"aria-describedby": hintId,
					"aria-selected": selectable ? String(isSelected) : undefined,
					"aria-busy": pendingAny ? "true" : undefined,
					"aria-disabled": locked === undefined ? undefined : "true",
					tabindex: isFocus ? "0" : "-1",
					title: locked !== undefined && locked !== props.readOnly ? locked : undefined,
					...sx(
						styles.card,
						isSelected && styles.cardSelected,
						item.attention === true && styles.cardAttention,
						model.dragging === item.id && styles.cardDragging,
						shown._tag === "Pending" && styles.cardPending,
						cardRefusals.length > 0 && styles.cardRefused,
						locked !== undefined && draggable && styles.cardLocked,
					),
				})
				.on("focusin", BoardMessage.FocusedCard({ item: item.id }))
				.on("click", ({ shift, ctrl, meta }) => BoardMessage.ClickedCard({ item: item.id, shift, mod: ctrl || meta }))
				.children(
					h.div.attrs(sx(styles.top)).children(
						item.prefix !== undefined && h.span.attrs(sx(styles.prefix)).children(item.prefix),
						item.busy !== undefined && BusyMark(h, item.busy),
						corner.length > 0 &&
							h.span.attrs(sx(styles.corner)).children(
								...corner.map((c) =>
									h.span.key(c.key).children(
										ValueView(h, {
											property: c.property,
											value: valueOf(c.key),
											compact: true,
											locale: props.locale,
										}),
									),
								),
							),
					),
					item.href === undefined
						? h.span.attrs(sx(styles.title)).children(item.title)
						: h.a.attrs({ href: item.href, tabindex: "-1", ...sx(styles.title) }).children(item.title),
					item.note !== undefined && h.span.attrs(sx(styles.note)).children(item.note),
					footer.length > 0 &&
						h.div.attrs(sx(styles.footer)).children(
							...footer.map((c) =>
								h.span
									.key(c.key)
									.attrs({
										title: `${c.property.label}: ${formatValue(c.property, valueOf(c.key), props.locale)}`,
										...sx(styles.chip, c.compact === true && styles.chipCompact),
									})
									.children(
										ValueView(h, {
											property: c.property,
											value: valueOf(c.key),
											compact: c.compact === true,
											locale: props.locale,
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
									.attrs({ type: "button", tabindex: "-1", "aria-label": "Dismiss", ...sx(styles.dismiss) })
									.on("click", BoardMessage.ClickedDismissRefusal({ request: r.request }))
									.children("×"),
							),
					),
				)
			return draggable && locked === undefined
				? card
						.draggable({ [DRAG_TYPE]: item.id })
						.on("dragstart", BoardMessage.StartedDrag({ item: item.id }))
						.on("dragend", BoardMessage.EndedDrag())
				: card
		}

		const columnView = (column: Column) => {
			const { group, items } = column
			const headingId = h.id("column", group.value)
			const over = model.dragging !== null && model.over?.group === group.value
			const scrollTo = model.scroll?.group === group.value ? model.scroll.to : undefined
			const sized = { keys: items.map((i) => i.id), itemSize: 96, initialCount: 24, overscan: 4 }
			return h.section
				.key(group.value || ":none")
				.attrs({ "aria-labelledby": headingId, ...sx(styles.column, over && styles.columnOver) })
				.dropTarget({ accepts: [DRAG_TYPE], dropEffect: "move" })
				.on("dragover", () => BoardMessage.DraggedOver({ group: group.value, item: null, below: true }))
				.on("drop", ({ data }) =>
					data[DRAG_TYPE] === undefined
						? undefined
						: BoardMessage.DroppedCard({
								item: data[DRAG_TYPE],
								group: group.value,
								on: over && model.over?.before !== null && model.over?.before !== undefined ? model.over.before : null,
								below: false,
							}),
				)
				.children(
					h.header.attrs(sx(styles.header)).children(
						group.glyph !== undefined && GlyphView(h, group.glyph),
						h.h3.attrs({ id: headingId, ...sx(styles.headerLabel) }).children(group.label),
						h.span.attrs({ "aria-label": `${items.length} cards`, ...sx(styles.count) }).children(String(items.length)),
						props.create !== undefined &&
							props.readOnly === undefined &&
							h.button
								.attrs({
									type: "button",
									"aria-label": `${props.create} in ${group.label}`,
									title: props.create,
									...sx(styles.add),
								})
								.on("click", BoardMessage.ClickedCreate({ group: group.value }))
								.children("+"),
					),
					items.length === 0
						? h.div.attrs(sx(styles.empty)).children(draggable ? "Drop a card here" : "No cards")
						: VirtualList(h, {
								key: group.value || ":none",
								props: scrollTo === undefined ? sized : { ...sized, scrollTo },
								onEmit: { Scrolled: () => undefined },
								view: (virtualList) =>
									virtualList
										.viewport(h.div)
										.attrs(sx(styles.viewport))
										.children(
											virtualList
												.list(h.div)
												.attrs({ role: "list", "aria-labelledby": headingId, ...sx(styles.list) })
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

		if (props.loading === true) {
			return h.div.attrs({ "aria-busy": "true", "aria-label": props.label, ...sx(styles.root) }).children(
				h.div.attrs(sx(styles.board)).children(
					...[0, 1, 2, 3].map((c) =>
						h.div
							.key(String(c))
							.attrs(sx(styles.column))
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
					draggable
						? "Arrows move between cards. Mod+Left or Right moves the card to the next column. Enter opens it."
						: "Arrows move between cards. Enter opens one.",
				),
			h.div
				.attrs({ role: "group", "aria-label": props.label, "data-board": "", ...sx(styles.board) })
				.on(
					"keydown",
					({ key, shift, alt, ctrl, meta, editable }) =>
						!editable && HANDLED.has(key) ? BoardMessage.PressedKey({ key, shift, alt, mod: ctrl || meta }) : undefined,
					{ preventDefault: true },
				)
				.on("dragend", BoardMessage.EndedDrag())
				.children(...layout.columns.map(columnView)),
		)
	},
})

/** For tests and apps: the card ids per column, as the board shows them. */
export const boardColumns = (model: BoardModel, props: BoardProps) =>
	layoutOf(model, props).columns.map((c) => ({ value: c.group.value, items: c.items.map((i) => i.id) }))
