import { Pan } from "@effect/ui-native/kit/Pan"
import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { UiSchema } from "effect/ui"
import { Schema } from "effect"
import { type BoardCardProperty, BoardEvents, BoardProps, type BoardLayout, columnMenuEntries, columnMenuPick, hiddenColumnsOf, layoutOf, lockedReason, planMove, shortTotal, shownValue, sortedDrop, sumOf, unfilteredBoard } from "../Board.core.ts"
import { Menu } from "./Menu.ts"
import { type Item, viewOf, visibleFields } from "../domain/Record.ts"
import { Edit, formatValue, isEmpty, prunePending, recordName, shownEdit } from "../domain/RecordQuery.ts"
import { countLabel, labels, localeRead } from "../locale/labels.ts"
import { boardLabels } from "../locale/en/board.ts"
import { makeRequestNonce } from "../RequestNonce.ts"
import { themeSource } from "../theme/key.ts"
import { localeSource } from "../locale/key.ts"
import { GlyphView } from "./Glyph.ts"
import { Icon } from "./Icon.ts"
import { Button } from "./Button.ts"
import { Sheet } from "./Sheet.ts"
import { Skeleton } from "./Skeleton.ts"
import { alpha, themed, themeOf, pressFeedback, holdDelay } from "./Theme.ts"
import { a11yState } from "./AccessibilityState.ts"
import { formatCount, formatNumber } from "../domain/Format.ts"
import { ContextMenu, contextMenuClosed, ContextMenuState } from "./ContextMenu.ts"
import { type MenuEntry, MenuEvents } from "../Menu.core.ts"
import { choiceEdits, recordMenuEntries, recordMenuPick } from "../RecordMenu.core.ts"

export { BoardCardProperty, BoardEvents, BoardProps } from "../Board.core.ts"

const { t } = labels(boardLabels)

// The board on a phone: the same columns, cards and requests as the browser's, from the shared rules
// in ../Board.core.ts. Columns sit side by side and scroll sideways; each scrolls its own cards. A
// long press picks a card up and a pan carries it to another column or place, drawn over the columns
// so no column clips it, while a faded copy holds its place; the card lands at once
// and a refusal sends it back with the reason on it. "Move to…" in a card's actions, or its sheet,
// does the same without dragging. A tap opens the card.
//
//   Board(h, { props: { label: "Issues", records, fields, view: { groupBy: "status" } }, onEmit: { RequestedEdit: (edit) => ... } })

const BoardMessage = UiSchema.TaggedEnum({
	MeasuredColumn: { group: Schema.String, x: Schema.Number, width: Schema.Number },
	/** "Clear filters" under a board the filter thins out */
	PressedClearFilters: {},
	MeasuredCard: { item: Schema.String, x: Schema.Number, y: Schema.Number, width: Schema.Number, height: Schema.Number },
	MeasuredList: { group: Schema.String, y: Schema.Number },
	MeasuredRow: { y: Schema.Number },
	/** a column stopped scrolling; `end` when its last card drawn is within a screen of the bottom */
	ScrolledColumn: { group: Schema.String, y: Schema.Number, end: Schema.Boolean },
	ScrolledRow: { x: Schema.Number },
	StartedDrag: { item: Schema.String },
	Dragged: { dx: Schema.Number, dy: Schema.Number },
	Dropped: {},
	CancelledDrag: {},
	PressedCard: { item: Schema.String },
	OpenedMove: { item: Schema.String },
	ClosedMove: {},
	PickedColumn: { group: Schema.String },
	ClickedCreate: { group: Schema.String },
	PressedShowMore: { group: Schema.String },
	PickedColumnMenu: { group: Schema.String, event: MenuEvents },
	PressedHiddenColumn: { group: Schema.String },
	ClickedDismissRefusal: { request: Schema.String },
	/** the finger left a card: after a long press with no move, its menu opens */
	ReleasedCard: { item: Schema.String },
	/** the card menu asks to open, close or show a submenu */
	ChangedCardMenu: { menu: ContextMenuState },
	/** a pick in the card menu opened on `item` */
	PickedCardMenu: { item: Schema.String, event: MenuEvents },
})

/** The card menu's first row: the "Move to" sheet. */
const MOVE = ":move"
/** How far a lifted card can drift, in points, and still open its menu when let go. */
const STILL = 6
type BoardMessage = typeof BoardMessage.Type

const BoardModel = Schema.Struct({
	nonce: Schema.String,
	seq: Schema.Number,
	pending: Schema.Array(Edit),
	dismissed: Schema.Array(Schema.String),
	placed: Schema.Array(Schema.Struct({ item: Schema.String, before: Schema.NullOr(Schema.String) })),
	/** each column's place in the row, and each card's in its column, as they last laid out */
	columns: Schema.Record(Schema.String, Schema.Struct({ x: Schema.Number, width: Schema.Number })),
	cards: Schema.Record(Schema.String, Schema.Struct({ x: Schema.Number, y: Schema.Number, width: Schema.Number, height: Schema.Number })),
	/** where each column's cards start under its head */
	lists: Schema.Record(Schema.String, Schema.Number),
	/** where the row of columns starts in the board, and how far it's scrolled sideways */
	row: Schema.Struct({ y: Schema.Number, x: Schema.Number }),
	/** how far each column is scrolled */
	offsets: Schema.Record(Schema.String, Schema.Number),
	/** how many cards each column shows: a screenful at first, a page more each time the reader nears its end or asks */
	shown: Schema.Record(Schema.String, Schema.Number),
	/** the card being carried, and how far */
	drag: Schema.NullOr(Schema.Struct({ item: Schema.String, dx: Schema.Number, dy: Schema.Number })),
	/** the card whose "Move to" sheet is open */
	moving: Schema.NullOr(Schema.String),
	/** a sentence for screen readers about the last move */
	said: Schema.String,
	/** the card menu, with the app's `menu`: open, and on which card */
	menu: ContextMenuState,
})
type BoardModel = typeof BoardModel.Type

/**
 * Cards a column draws at first: a phone column holds about six, so a board of thousands opens with
 * a screenful each. Its first draw of 50 a column took 600 ms to commit on an Android phone.
 */
const FIRST_PAGE = 12
/** Cards a column draws more as it nears its end, or on "Show more". */
const COLUMN_PAGE = 50
const shownIn = (model: Pick<BoardModel, "shown">, group: string) => model.shown[group] ?? FIRST_PAGE

/**
 * Where a carried card would land: the column under its middle, and the card it would sit before
 * there (null for the end). Columns and cards are where they last laid out, less each column's scroll.
 * A sorted board takes a card from another column in its own order (`sorted`, no place): a phone has
 * no key to hold for placing it, so only its own column's order can be changed by hand.
 */
const dropTarget = (
	model: BoardModel,
	layout: BoardLayout,
	sorting: ReturnType<typeof sortedDrop>,
): { readonly group: string; readonly before: string | null | undefined; readonly sorted: boolean } | null => {
	const drag = model.drag
	if (drag === null) return null
	const at = layout.at.get(drag.item)
	const from = at === undefined ? undefined : layout.columns[at[0]]
	const card = model.cards[drag.item]
	const source = from === undefined ? undefined : model.columns[from.group.value]
	if (from === undefined || card === undefined || source === undefined) return null
	const x = source.x + source.width / 2 + drag.dx
	const column = layout.columns.find((c) => {
		const box = model.columns[c.group.value]
		return box !== undefined && x >= box.x && x < box.x + box.width
	}) ?? (x < source.x ? layout.columns[0] : layout.columns.at(-1))
	if (column === undefined) return null
	const across = column !== from
	if (sorting !== undefined && (across || !sorting.placeable)) return { group: column.group.value, before: undefined, sorted: across }
	// the card's middle, in the target column's own coordinates
	const y = card.y - (model.offsets[from.group.value] ?? 0) + card.height / 2 + drag.dy + (model.offsets[column.group.value] ?? 0)
	const before = column.items.find((i) => {
		if (i.id === drag.item) return false
		const box = model.cards[i.id]
		return box !== undefined && y < box.y + box.height / 2
	})
	// below the last card drawn in a longer column: before the first it holds back, not at its very end
	const next = before ?? column.items.slice(shownIn(model, column.group.value)).find((i) => i.id !== drag.item)
	return { group: column.group.value, before: next?.id ?? null, sorted: false }
}

const styles = themed((t) => ({
	root: { flex: 1, gap: t.space.sm },
	notice: { ...t.type.body, color: t.color.warning, paddingHorizontal: t.space.lg },
	hiddenFooter: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: t.space.sm, minHeight: t.density.row, paddingHorizontal: t.space.lg, borderTopWidth: t.stroke.hairline, borderColor: t.color.line },
	hiddenText: { ...t.type.meta, color: t.color.muted, fontVariant: ["tabular-nums"] },
	// the columns fill the height left, so each column's cards have room to scroll; a row, as a
	// horizontal scroll view is, so its content takes the full height (Android doesn't stretch it)
	columns: { flex: 1, flexDirection: "row" },
	row: { paddingHorizontal: t.space.lg, gap: t.space.md, alignItems: "stretch" },
	column: { backgroundColor: t.color.sidebar, borderRadius: t.corner.card, borderCurve: "continuous", paddingVertical: t.space.sm, flexShrink: 0 },
	columnOver: { backgroundColor: t.color.selected },
	// a sorted column a card is carried over: it says the card lands in order
	sortedHint: {
		position: "absolute",
		top: 0,
		end: 0,
		bottom: 0,
		start: 0,
		zIndex: 5,
		alignItems: "center",
		justifyContent: "center",
		gap: t.space.xs,
		padding: t.space.xl,
		borderRadius: t.corner.card,
		borderCurve: "continuous",
		borderWidth: t.stroke.hairline,
		borderColor: t.color.lineStrong,
		backgroundColor: alpha(t.color.panel, 0.92),
	},
	sortedTitle: { ...t.type.control, color: t.color.fg, textAlign: "center" },
	sortedBody: { ...t.type.meta, color: t.color.muted, textAlign: "center" },
	head: { flexDirection: "row", alignItems: "center", gap: t.space.sm, paddingHorizontal: t.space.md, minHeight: t.density.control },
	headText: { ...t.type.control, fontSize: t.font.base, fontWeight: t.weight.semibold, color: t.color.fg, flexShrink: 1 },
	headCount: { ...t.type.meta, color: t.color.faint, fontVariant: ["tabular-nums"] },
	over: { color: t.color.warning },
	total: { ...t.type.meta, color: t.color.muted, fontVariant: ["tabular-nums"] },
	spacer: { flex: 1 },
	rail: { width: 200, flexShrink: 0, gap: t.space.xxs, paddingTop: t.space.xs },
	railTitle: { ...t.type.meta, color: t.color.muted, paddingHorizontal: t.space.sm, paddingBottom: t.space.xs },
	railItem: { flexDirection: "row", alignItems: "center", gap: t.space.sm, minHeight: t.density.row, paddingHorizontal: t.space.sm, borderRadius: t.corner.control },
	railLabel: { ...t.type.control, color: t.color.fg, flex: 1, minWidth: 0 },
	add: { width: t.density.control, height: t.density.control, alignItems: "center", justifyContent: "center", borderRadius: t.corner.control },
	pressed: { backgroundColor: t.color.hover },
	cards: { flex: 1 },
	cardsBody: { paddingHorizontal: t.space.sm, gap: t.space.sm, paddingBottom: t.space.md },
	card: {
		backgroundColor: t.color.panel,
		borderWidth: t.stroke.hairline,
		borderColor: t.color.line,
		borderRadius: t.corner.control,
		borderCurve: "continuous",
		padding: t.space.lg,
		gap: t.space.sm,
		...t.shadow.card,
	},
	cardCompact: { padding: t.space.md, gap: t.space.xs },
	cardPressed: { backgroundColor: t.color.hover },
	cardLifted: { ...t.shadow.raised, opacity: 0.96 },
	cardHeld: { opacity: t.state.dragged },
	carried: { position: "absolute", zIndex: 10 },
	cardPending: { opacity: 0.7 },
	cardRefused: { borderColor: t.color.danger },
	top: { flexDirection: "row", alignItems: "center", gap: t.space.sm },
	prefix: { ...t.type.meta, color: t.color.muted, flex: 1, minWidth: 0 },
	title: { ...t.type.body, fontSize: t.font.base, fontWeight: t.weight.medium, color: t.color.fg },
	footer: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: t.space.xs },
	// each value in its own outline, as in the browser: "Urgent", "Public API v2" and "5" read apart
	chip: { flexShrink: 1, minHeight: 22, justifyContent: "center", paddingHorizontal: t.space.sm, borderRadius: t.corner.pill, borderWidth: t.stroke.hairline, borderColor: t.color.line },
	valueText: { ...t.type.meta, color: t.color.muted, flexShrink: 1 },
	refusal: { flexDirection: "row", alignItems: "center", gap: t.space.sm },
	refusalText: { ...t.type.meta, color: t.color.danger, flex: 1 },
	dismiss: { ...t.type.meta, color: t.color.fg, fontWeight: t.weight.semibold, paddingVertical: t.space.xs },
	drop: { height: 3, borderRadius: t.corner.pill, backgroundColor: alpha(t.color.accent, 0.6), marginHorizontal: t.space.sm },
	// an empty column is a drop zone, as on the web: a dashed hairline around the words
	empty: { marginHorizontal: t.space.xs, paddingVertical: t.space.xl, borderRadius: t.corner.control, borderWidth: t.stroke.hairline, borderStyle: "dashed", borderColor: t.color.line, alignItems: "center" },
	emptyText: { ...t.type.meta, color: t.color.faint, textAlign: "center" },
	more: { minHeight: t.density.control, alignItems: "center", justifyContent: "center", borderRadius: t.corner.control },
	moreText: { ...t.type.control, color: t.color.muted },
	option: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.row, paddingHorizontal: t.space.md, borderRadius: t.corner.control },
	optionText: { ...t.type.control, fontSize: t.font.lg, color: t.color.fg, flex: 1 },
	options: { marginHorizontal: -t.space.md },
	spoken: { position: "absolute", width: 1, height: 1, opacity: 0 },
	loading: { paddingHorizontal: t.space.md, gap: t.space.md },
} as const))

const WIDTH = { regular: 280, narrow: 240 } as const

export const Board = Native.component({
	name: "Board",
	props: BoardProps,
	model: BoardModel,
	message: BoardMessage,
	events: BoardEvents,
	reads: { locale: localeSource, theme: themeSource },
}).make({
	init: () => ({
		nonce: makeRequestNonce(),
		seq: 0,
		pending: [],
		dismissed: [],
		placed: [],
		columns: {},
		cards: {},
		lists: {},
		row: { y: 0, x: 0 },
		offsets: {},
		shown: {},
		drag: null,
		moving: null,
		said: "",
		menu: contextMenuClosed,
	}),
	update: ($, message) => {
		const props = $.props
		const model = $.model
		const pending = prunePending(model.pending, props.records, props.outcomes, model.dismissed)
		const layout = layoutOf({ pending, placed: model.placed }, props)
		const move = (item: string, group: string, before: string | null | undefined) => {
			const plan = planMove({ pending, placed: model.placed }, props, layout, { item, to: group, before, request: `${model.nonce}.${model.seq}` })
			switch (plan._tag) {
				case "None":
					return $.evolve({ drag: null, moving: null })
				// a card dropped among others sorted by a choice takes its neighbours' (a priority)
				case "Reorder":
					return plan.sorted
						.reduce(
							(step, edit) => step.emit(BoardEvents.RequestedEdit(edit)),
							$.evolve({ drag: null, moving: null, placed: plan.placed, pending: [...pending, ...plan.sorted], seq: model.seq + 1, said: plan.said }),
						)
						.emit(BoardEvents.RequestedReorder({ item, before: plan.before }))
				case "Edit": {
					const step = plan.sorted.reduce(
						(st, edit) => st.emit(BoardEvents.RequestedEdit(edit)),
						$.evolve({ drag: null, moving: null, placed: plan.placed, pending: [...pending, plan.edit, ...plan.sorted], seq: model.seq + 1, said: plan.said })
							.emit(BoardEvents.RequestedEdit(plan.edit)),
					)
					return plan.before === undefined ? step : step.emit(BoardEvents.RequestedReorder({ item, before: plan.before }))
				}
			}
		}
		return BoardMessage.match(message, {
			MeasuredColumn: ({ group, x, width }) => $.evolve({ columns: { ...model.columns, [group]: { x, width } } }),
			MeasuredCard: ({ item, x, y, width, height }) => $.evolve({ cards: { ...model.cards, [item]: { x, y, width, height } } }),
			MeasuredList: ({ group, y }) => $.evolve({ lists: { ...model.lists, [group]: y } }),
			MeasuredRow: ({ y }) => $.evolve({ row: { ...model.row, y } }),
			ScrolledColumn: ({ group, y, end }) => {
				const items = layout.columns.find((c) => c.group.value === group)?.items.length ?? 0
				const more = end && shownIn(model, group) < items
				return $.evolve({ offsets: { ...model.offsets, [group]: y }, ...(more ? { shown: { ...model.shown, [group]: shownIn(model, group) + COLUMN_PAGE } } : {}) })
			},
			ScrolledRow: ({ x }) => $.evolve({ row: { ...model.row, x } }),
			StartedDrag: ({ item }) => {
				const card = layout.byId.get(item)
				return card === undefined || lockedReason(props, card, layout.groupBy) !== undefined ? $.model : $.evolve({ drag: { item, dx: 0, dy: 0 } })
			},
			// a card carried away from its menu closes it
			Dragged: ({ dx, dy }) =>
				model.drag === null
					? $.model
					: $.evolve({ drag: { ...model.drag, dx, dy }, ...(model.menu.open && Math.hypot(dx, dy) > STILL ? { menu: contextMenuClosed } : {}) }),
			Dropped: () => {
				const target = dropTarget(model, layout, sortedDrop(props))
				return model.drag === null || target === null ? $.evolve({ drag: null }) : move(model.drag.item, target.group, target.before)
			},
			CancelledDrag: () => $.evolve({ drag: null }),
			PressedCard: ({ item }) => $.emit(BoardEvents.RequestedOpen({ item })),
			OpenedMove: ({ item }) => $.evolve({ moving: item }),
			ClosedMove: () => $.evolve({ moving: null }),
			PressedClearFilters: () => $.emit(BoardEvents.RequestedView({ view: unfilteredBoard(props) })),
			PickedColumn: ({ group }) => (model.moving === null ? $.model : move(model.moving, group, undefined)),
			ClickedCreate: ({ group }) => $.emit(BoardEvents.RequestedCreate({ group })),
			PickedColumnMenu: ({ group, event }) => {
				const pick = columnMenuPick(props, event)
				if (pick === null || pick._tag === "Collapse") return $.model
				return pick._tag === "Hide" ? $.emit(BoardEvents.RequestedColumnVisibility({ group, hidden: true })) : $.emit(BoardEvents.RequestedView({ view: pick.view }))
			},
			PressedHiddenColumn: ({ group }) => $.emit(BoardEvents.RequestedColumnVisibility({ group, hidden: false })),
			PressedShowMore: ({ group }) => $.evolve({ shown: { ...model.shown, [group]: shownIn(model, group) + COLUMN_PAGE } }),
			ClickedDismissRefusal: ({ request }) => $.evolve({ dismissed: [...model.dismissed, request].slice(-50) }),
			// a card lifted and let go where it was opens its menu; the card stays up under it
			ReleasedCard: ({ item }) =>
				props.menu === undefined || model.drag?.item !== item || Math.hypot(model.drag.dx, model.drag.dy) > STILL || !layout.byId.has(item)
					? $.model
					: $.evolve({ menu: { open: true, target: item, submenu: null } }),
			ChangedCardMenu: ({ menu }) => $.evolve({ menu, ...(menu.open ? {} : { drag: null }) }),
			PickedCardMenu: ({ item, event }) => {
				const done = { menu: contextMenuClosed, drag: null }
				const card = layout.byId.get(item)
				if (card === undefined) return $.evolve(done)
				if (event._tag === "RequestedPick" && event.value === MOVE) return $.evolve({ ...done, moving: item })
				const pick = recordMenuPick(event)
				const finished = pick._tag === "Action" || pick.checked === undefined ? done : {}
				if (pick._tag === "Action") return $.evolve(finished).emit(BoardEvents.RequestedAction({ action: pick.action, items: [item] }))
				// a column's field moves the card there, as a drop does
				if (pick.key === layout.groupBy) return move(item, pick.choice ?? "", undefined).evolve(done)
				const field = props.fields.find((f) => f.key === pick.key)
				if (field === undefined || lockedReason(props, card, pick.key) !== undefined) return $.evolve(finished)
				const edits = choiceEdits(field, [card], (c, key) => shownValue({ pending, placed: model.placed }, props, c, key), pick).map(
					(e, index) => ({ request: `${model.nonce}.${model.seq + index}`, item: e.item, key: pick.key, value: e.value }),
				)
				return edits.reduce((step, edit) => step.emit(BoardEvents.RequestedEdit(edit)), $.evolve({ ...finished, seq: model.seq + edits.length, pending: [...pending, ...edits] }))
			},
		})
	},
	view: (h, model) => {
		const props = h.props
		const theme = themeOf(h)
		const s = styles(theme)
		const locale = props.locale ?? localeRead(h)?.locale
		const pending = prunePending(model.pending, props.records, props.outcomes, model.dismissed)
		const state = { pending, placed: model.placed }
		const layout = layoutOf(state, props)
		const groupBy = layout.groupBy
		const width = WIDTH[props.columnWidth ?? "regular"]
		const compact = props.density === "compact"
		const sorting = sortedDrop(props)
		const target = dropTarget(model, layout, sorting)
		const view = viewOf(props.view, "board")
		const shown = visibleFields(props.fields, view)
		const cardFields: ReadonlyArray<BoardCardProperty> = props.card ?? shown.filter((p) => p.key !== groupBy).map((p) => ({ key: p.key }))
		const totalField = props.total === undefined ? undefined : props.fields.find((f) => f.key === props.total)

		// where the carried card starts, in the board's own coordinates: its column's place in the row,
		// less the row's scroll, and its place in the column, less the column's scroll
		const carriedAt = (id: string) => {
			const at = layout.at.get(id)
			const group = at === undefined ? undefined : layout.columns[at[0]]?.group.value
			const column = group === undefined ? undefined : model.columns[group]
			const box = model.cards[id]
			const top = group === undefined ? undefined : model.lists[group]
			if (group === undefined || column === undefined || box === undefined || top === undefined) return undefined
			return { left: column.x - model.row.x + box.x, top: model.row.y + top + box.y - (model.offsets[group] ?? 0), width: box.width }
		}

		const cardParts = (item: Item) => {
			const dragging = model.drag?.item === item.id
			const moving = shownEdit(pending, props.outcomes, item, groupBy)
			const refused = moving._tag === "Refused" ? moving : null
			const locked = lockedReason(props, item, groupBy)
			const name = recordName(item)
			const values = cardFields.flatMap((c) => {
				const property = props.fields.find((f) => f.key === c.key)
				const value = shownValue(state, props, item, c.key)
				return property === undefined || isEmpty(value) ? [] : [{ c, property, text: formatValue(property, value, locale) }]
			})
			const corner = values.filter((v) => v.c.at === "corner")
			const described = [name, ...values.map((v) => `${v.property.label}: ${v.text}`)].join(". ")
			const cardStyle = {
				...s.card,
				...(compact ? s.cardCompact : {}),
				...(moving._tag === "Pending" ? s.cardPending : {}),
				...(refused !== null ? s.cardRefused : {}),
			}
			const content = [
				// the prefix and the corner share a row over the title, as in the browser: a long prefix
				// (a company's name) then never runs into the title
				(item.prefix !== undefined || corner.length > 0) &&
					h.view.style(s.top).children(
						h.text.style(s.prefix).prop("numberOfLines", 1).children(item.prefix ?? ""),
						...corner.map((v) => h.text.key(v.c.key).style(s.valueText).prop("importantForAccessibility", "no").prop("numberOfLines", 1).children(v.text)),
					),
				h.text.style(s.title).prop("numberOfLines", 3).children(item.title),
				values.some((v) => v.c.at !== "corner") &&
					h.view.style(s.footer).prop("importantForAccessibility", "no-hide-descendants").children(
						...values.filter((v) => v.c.at !== "corner").map((v) => h.view.key(v.c.key).style(s.chip).children(h.text.style(s.valueText).prop("numberOfLines", 1).children(v.text))),
					),
			]
			return { item, dragging, cardStyle, content, refused, locked, described }
		}

		const card = (item: Item) => {
			const { dragging, cardStyle, content, refused, locked, described } = cardParts(item)
			const body = Pressable(h, {
				onPress: BoardMessage.PressedCard({ item: item.id }),
				// a long press lifts the card to carry; let go in place, it opens the card's menu. A card that
				// can't move opens the menu at once
				...(locked === undefined
					? { onLongPress: BoardMessage.StartedDrag({ item: item.id }), ...(props.menu === undefined ? {} : { onPressOut: BoardMessage.ReleasedCard({ item: item.id }) }) }
					: props.menu === undefined ? {} : { onLongPress: BoardMessage.ChangedCardMenu({ menu: { open: true, target: item.id, submenu: null } }) }),
				props: { ...pressFeedback(s.cardPressed), delayLongPress: holdDelay },
			})
				.style(cardStyle)
				.prop("role", "button")
				.prop("accessibilityLabel", described)
				.prop("accessibilityHint", locked)
				.prop("accessibilityActions", locked === undefined ? [{ name: "move", label: t(h, "board.move") }] : [])
				.on("accessibilityAction", ({ actionName }) => (actionName === "move" ? BoardMessage.OpenedMove({ item: item.id }) : undefined))
				.on("layout", ({ layout: box }) => BoardMessage.MeasuredCard({ item: item.id, x: box.x, y: box.y, width: box.width, height: box.height }))
				.prop("testID", `card-${item.id}`)
				.children(
					...content,
					refused !== null &&
						h.view.style(s.refusal).prop("accessibilityLiveRegion", "polite").children(
							h.text.style(s.refusalText).children(refused.message),
							Pressable(h, { onPress: BoardMessage.ClickedDismissRefusal({ request: refused.request }), props: { hitSlop: 8 } })
								.prop("role", "button")
								.prop("accessibilityLabel", t(h, "board.dismiss"))
								.children(h.text.style(s.dismiss).children(t(h, "board.dismiss"))),
						),
				)
			// carried, the card is drawn over the columns (see `carried`); here a faded copy holds its place
			// and keeps the pan, so the gesture lives on. Until it's measured, it lifts where it is.
			const lifted = !dragging || model.drag === null ? body
				: carriedAt(item.id) !== undefined ? body.style({ ...cardStyle, ...s.cardHeld })
				: body.style({ ...cardStyle, ...s.cardLifted, zIndex: 10, transform: [{ translateX: model.drag.dx }, { translateY: model.drag.dy }, { scale: 1.02 }] })
			// the pan only answers once a long press has picked the card up; until then the column scrolls
			return Pan(h, {
				element: lifted,
				props: { threshold: dragging ? 0 : 10_000, capture: dragging },
				onMove: (g) => (dragging ? BoardMessage.Dragged({ dx: g.dx, dy: g.dy }) : undefined),
				onEnd: () => (dragging ? BoardMessage.Dropped() : undefined),
				onCancel: () => (dragging ? BoardMessage.CancelledDrag() : undefined),
			}).key(item.id)
		}

		const marker = (key: string) => h.view.key(key).style(s.drop).prop("importantForAccessibility", "no")

		const columnWords = {
			collapse: t(h, "board.collapseColumn"),
			hide: t(h, "board.hideColumn"),
			sortBy: t(h, "board.sortBy"),
			manual: t(h, "board.manualOrder"),
			ascending: t(h, "board.ascending"),
			descending: t(h, "board.descending"),
		}
		const hiddenColumns = hiddenColumnsOf(props)
		// the columns the app hides wait after the last one, with their counts, to be shown again
		const rail =
			hiddenColumns.length > 0 &&
			h.view.key("hidden-columns").style(s.rail).children(
				h.text.style(s.railTitle).prop("role", "heading").children(t(h, "board.hiddenColumns")),
				...hiddenColumns.map((g) =>
					Pressable(h, { onPress: BoardMessage.PressedHiddenColumn({ group: g.value }), props: { ...pressFeedback(s.pressed) } })
						.key(g.value || "none")
						.style(s.railItem)
						.prop("role", "button")
						.prop("accessibilityLabel", t(h, "board.showLabel", { label: g.label }) + `, ${g.items.length}`)
						.children(
							g.glyph !== undefined && h.view.prop("importantForAccessibility", "no-hide-descendants").children(GlyphView(h, g.glyph)),
							h.text.style(s.railLabel).prop("numberOfLines", 1).children(g.label),
							h.text.style(s.headCount).children(String(g.items.length)),
						),
				),
			)
		const column = (c: BoardLayout["columns"][number]) => {
			const group = c.group.value
			const limit = props.limits?.[group]
			const overLimit = limit !== undefined && c.items.length > limit
			const total = totalField === undefined ? undefined : shortTotal(totalField, sumOf(c.items, totalField.key), locale)
			const over = target !== null && model.drag !== null && target.group === group
			const count = shownIn(model, group)
			const hidden = c.items.length - count
			// a line where the carried card would land
			const cards = c.items.slice(0, count).flatMap((item) =>
				over && target.before === item.id && item.id !== model.drag?.item ? [marker(`drop-${item.id}`), card(item)] : [card(item)],
			)
			return h.view
				.key(group || "none")
				.style({ ...s.column, width, ...(over ? s.columnOver : {}) })
				.prop("accessibilityLabel", c.group.label)
				.prop("testID", `column-${group || "none"}`)
				.on("layout", ({ layout: box }) => BoardMessage.MeasuredColumn({ group, x: box.x, width: box.width }))
				.children(
					h.view.style(s.head).children(
						c.group.glyph !== undefined && h.view.prop("importantForAccessibility", "no-hide-descendants").children(GlyphView(h, c.group.glyph)),
						h.text.style(s.headText).prop("role", "heading").prop("numberOfLines", 1).children(c.group.label),
						h.text
							.style({ ...s.headCount, ...(overLimit ? s.over : {}) })
							.prop("accessibilityLabel", limit === undefined ? (c.total === undefined ? undefined : t(h, "board.shownOfTotal", { shown: formatNumber(c.items.length, locale), total: formatNumber(c.total, locale) })) : overLimit ? t(h, "board.nOfLimitOver", { n: c.items.length, limit }) : t(h, "board.nOfLimit", { n: c.items.length, limit }))
							.children(limit !== undefined ? `${c.items.length}/${limit}` : c.total !== undefined ? `${formatNumber(c.items.length, locale)} / ${formatNumber(c.total, locale)}` : String(c.items.length)),
						total !== undefined && h.text.style(s.total).children(total),
						h.view.style(s.spacer),
						Menu(h, {
							key: `column-menu-${group}`,
							props: { label: t(h, "board.columnOptions", { label: c.group.label }), iconOnly: true, size: "xs", emphasis: "ghost", entries: columnMenuEntries(props, columnWords, { collapse: false }) },
							onEmit: {
								RequestedPick: (event) => BoardMessage.PickedColumnMenu({ group, event: MenuEvents.RequestedPick(event) }),
								RequestedToggle: (event) => BoardMessage.PickedColumnMenu({ group, event: MenuEvents.RequestedToggle(event) }),
								RequestedPickRadio: (event) => BoardMessage.PickedColumnMenu({ group, event: MenuEvents.RequestedPickRadio(event) }),
							},
						}),
						props.create !== undefined &&
							props.readOnly === undefined &&
							Pressable(h, { onPress: BoardMessage.ClickedCreate({ group }), props: { ...pressFeedback(s.pressed), hitSlop: 4 } })
								.style(s.add)
								.prop("role", "button")
								.prop("accessibilityLabel", t(h, "board.createInLabel", { create: props.create, label: c.group.label }))
								.children(Icon(h, "plus", { size: 16, color: theme.color.muted })),
					),
					h.scroll
						.style(s.cards)
						.contentContainerStyle(s.cardsBody)
						.prop("testID", `cards-${group || "none"}`)
						.on("layout", ({ layout: box }) => BoardMessage.MeasuredList({ group, y: box.y }))
						.scrollEventThrottle(32)
						.prop("scrollEnabled", model.drag === null)
						.on("scrollEndDrag", ({ y, height, contentHeight }) => BoardMessage.ScrolledColumn({ group, y, end: y + height * 2 >= contentHeight }))
						.on("momentumScrollEnd", ({ y, height, contentHeight }) => BoardMessage.ScrolledColumn({ group, y, end: y + height * 2 >= contentHeight }))
						.children(
							...cards,
							hidden > 0 &&
								Pressable(h, { onPress: BoardMessage.PressedShowMore({ group }), props: pressFeedback(s.pressed) })
									.key("more")
									.style(s.more)
									.prop("role", "button")
									.prop("testID", `more-${group || "none"}`)
									.children(h.text.style(s.moreText).children(t(h, "board.showMore", { n: formatNumber(Math.min(hidden, COLUMN_PAGE), locale) }))),
							over && target.before === null && marker("drop-end"),
							c.items.length === 0 && h.view.key("empty").style(s.empty).children(h.text.style(s.emptyText).children(model.drag === null ? t(h, "board.noCards") : t(h, "board.dropACardHere"))),
						),
					over &&
						target.sorted &&
						sorting !== undefined &&
						h.view
							.key("sorted-hint")
							.style(s.sortedHint)
							.prop("pointerEvents", "none")
							.prop("testID", `sorted-hint-${group || "none"}`)
							.children(
								h.text.style(s.sortedTitle).children(t(h, "board.sortedByLabel", { label: sorting.field.label })),
								h.text.style(s.sortedBody).children(t(h, "board.landsInOrder")),
							),
				)
		}

		// the carried card, over every column, following the finger; it takes no touches of its own
		const carried = () => {
			const item = model.drag === null ? undefined : layout.byId.get(model.drag.item)
			const at = item === undefined ? undefined : carriedAt(item.id)
			if (item === undefined || at === undefined || model.drag === null) return null
			const { cardStyle, content } = cardParts(item)
			return h.view
				.key("carried")
				.style({ ...s.carried, left: at.left, top: at.top, width: at.width, transform: [{ translateX: model.drag.dx }, { translateY: model.drag.dy }, { scale: 1.02 }] })
				.prop("pointerEvents", "none")
				.prop("importantForAccessibility", "no-hide-descendants")
				.prop("testID", "carried-card")
				.children(h.view.style({ ...cardStyle, ...s.cardLifted }).children(...content))
		}

		const moving = model.moving === null ? undefined : layout.byId.get(model.moving)
		const current = moving === undefined ? undefined : String(shownValue(state, props, moving, groupBy) ?? "")

		// the card menu: "Move to" first, then the fields' choices and the app's entries
		const menuCard = model.menu.target === null ? undefined : layout.byId.get(model.menu.target)
		const menuEntries: ReadonlyArray<MenuEntry> = props.menu === undefined || menuCard === undefined
			? []
			: [
					...(lockedReason(props, menuCard, groupBy) === undefined ? [{ _tag: "Item" as const, value: MOVE, label: t(h, "board.move") }, { _tag: "Separator" as const }] : []),
					...recordMenuEntries({ fields: props.fields, shortcuts: props.shortcuts ?? [], menu: props.menu, targets: [menuCard], shown: (c, key) => shownValue(state, props, c, key) }),
				]

		const screen = h.view.style(s.root).prop("accessibilityLabel", props.label).children(
			props.notice != null && h.text.style(s.notice).prop("accessibilityLiveRegion", "polite").children(props.notice),
			props.readOnly !== undefined && h.text.style(s.notice).children(props.readOnly),
			h.text.style(s.spoken).prop("accessibilityLiveRegion", "polite").children(model.said),
			props.loading === true
				? h.view.style({ ...s.row, flexDirection: "row" }).children(
						...[0, 1].map((i) =>
							h.view.key(`${i}`).style({ ...s.column, ...s.loading, width }).children(Skeleton(h, { shape: "text", width: "40%" }), Skeleton(h, { shape: "rect", height: 72 }), Skeleton(h, { shape: "rect", height: 72 })),
						),
					)
				: h.scroll
						.horizontal(true)
						.style(s.columns)
						.prop("scrollEnabled", model.drag === null)
						.contentContainerStyle(s.row)
						.prop("testID", "columns")
						.on("layout", ({ layout: box }) => BoardMessage.MeasuredRow({ y: box.y }))
						.on("scrollEndDrag", ({ x }) => BoardMessage.ScrolledRow({ x }))
						.on("momentumScrollEnd", ({ x }) => BoardMessage.ScrolledRow({ x }))
						.children(...layout.columns.map(column), rail),
			// what the filter hides, and the way back: "8 issues hidden by filters · Clear filters"
			layout.hidden > 0 &&
				h.view.style(s.hiddenFooter).children(
					h.text.style(s.hiddenText).children(
						t(h, "board.hiddenByFilters", { count: props.noun === undefined ? countLabel(h, layout.hidden, "card", locale) : formatCount(layout.hidden, props.noun.one, props.noun.other, locale) }),
					),
					Button(h, { label: t(h, "board.clearFilters"), size: "sm", emphasis: "ghost", onPress: BoardMessage.PressedClearFilters() }),
				),
			carried(),
			Sheet(h, {
				key: "move",
				open: moving !== undefined,
				title: moving === undefined ? "" : recordName(moving),
				onOpenChange: (open) => (open ? undefined : BoardMessage.ClosedMove()),
				children: h.view.style(s.options).prop("role", "radiogroup").children(
					...layout.columns.map((c) => {
						const checked = c.group.value === current || (current === "" && c.group.value === "")
						return Pressable(h, { onPress: BoardMessage.PickedColumn({ group: c.group.value }), props: { ...pressFeedback(s.pressed) } })
							.key(c.group.value || "none")
							.style(s.option)
							.prop("role", "radio")
							.prop("accessibilityLabel", c.group.label)
							.prop("accessibilityState", a11yState({ checked }))
							.children(
								c.group.glyph !== undefined && GlyphView(h, c.group.glyph),
								h.text.style(s.optionText).children(c.group.label),
								checked && Icon(h, "check", { size: 18, color: theme.color.accent }),
							)
					}),
				),
			}),
		)
		return props.menu === undefined
			? screen
			: ContextMenu(h, {
					key: "card-menu",
					state: model.menu,
					onStateChange: (menu) => BoardMessage.ChangedCardMenu({ menu }),
					entries: menuEntries,
					title: menuCard === undefined ? undefined : recordName(menuCard),
					onSelect: (event, target) => (target === null ? undefined : BoardMessage.PickedCardMenu({ item: target, event })),
					fill: true,
					view: () => screen,
				})
	},
})
