import { Pressable } from "@effect/ui-native/kit/Pressable"
import { VirtualList } from "@effect/ui-native/kit/VirtualList"
import * as Native from "@effect/ui-native/Native"
import { UiSchema } from "effect/ui"
import { Schema } from "effect"
import { formatCount, formatNumber } from "../domain/Format.ts"
import { type Item, NewChoice, type Property, RecordViewEvents, type Value } from "../domain/Record.ts"
import { Edit, fieldLocked, formatValue, isEmpty, optionOf, recordName, shownEdit } from "../domain/RecordQuery.ts"
import { countLabel, labels, localeRead } from "../locale/labels.ts"
import { localeSource } from "../locale/key.ts"
import { recordListLabels } from "../locale/en/recordList.ts"
import { selectionBarLabels } from "../locale/en/selectionBar.ts"
import { only } from "../Emit.ts"
import { asksMore, createIn, type Entry, foldKey, groupKey, iconOnly, layoutOf, nearEnd, type RecordListColumn, RecordListEvents, RecordListProps, rowKey, unfiltered } from "../RecordList.core.ts"
import { themeSource } from "../theme/key.ts"
import { Button } from "./Button.ts"
import { EmptyState } from "./EmptyState.ts"
import { PullToRefresh } from "./PullToRefresh.ts"
import { GlyphView } from "./Glyph.ts"
import { Icon } from "./Icon.ts"
import { Sheet } from "./Sheet.ts"
import { SkeletonList } from "./Skeleton.ts"
import { alpha, themed, themeOf, pressFeedback } from "./Theme.ts"
import { a11yState } from "./AccessibilityState.ts"
import { ContextMenu, contextMenuClosed, ContextMenuState } from "./ContextMenu.ts"
import { Menu } from "./Menu.ts"
import { type MenuEntry, MenuEvents } from "../Menu.core.ts"
import { choiceEdits, recordMenuEntries, recordMenuPick } from "../RecordMenu.core.ts"

export { RecordListColumn, RecordListEvents, RecordListProps } from "../RecordList.core.ts"

const { t: tBar } = labels(selectionBarLabels)
// the Actions menu's values for the app's actions, apart from the record menu's
const BAR_ACTION = "selection-bar:action:"
const { t } = labels(recordListLabels)

// Record List on a phone: grouped, sorted rows of records, filtered by the view, as the browser's
// (../RecordList.core.ts). A tap opens a record; a long press starts selecting, and then taps add
// and remove rows while a bar offers the view's actions for them. A group header folds its rows
// away, and with `create` adds a record in that group. Only the rows on screen are drawn, so ten
// thousand cost what forty do. When the app answers edits (it passes `outcomes`), a row's choice and
// checkbox chips change in place: a tap opens the choices in a sheet, and a pick on a selected row
// sets every selected row. Other fields are edited on the record's own screen (Record Detail).
//
//   RecordList(h, { props: { label: "Issues", records, fields, view }, onEmit: { RequestedOpen: ({ item }) => ..., Selected: ..., ... } })

const RecordListMessage = UiSchema.TaggedEnum({
	PressedRow: { item: Schema.String },
	LongPressedRow: { item: Schema.String },
	ToggledGroup: { group: Schema.String },
	/** the reader came near the list's end */
	NearedEnd: {},
	PressedAction: { action: Schema.String },
	PressedClear: {},
	PressedCreate: { group: Schema.optional(Schema.String) },
	/** "Clear filters" under a list the filter thins out */
	PressedClearFilters: {},
	PressedChip: { item: Schema.String, key: Schema.String },
	PickedValue: { value: Schema.NullOr(Schema.Union([Schema.String, Schema.Boolean])) },
	ClosedPicker: {},
	PulledList: {},
	/** the long-press menu asks to open, close or show a submenu */
	ChangedRowMenu: { menu: ContextMenuState },
	/** a pick in the long-press menu opened on `item` */
	PickedRowMenu: { item: Schema.String, event: MenuEvents },
})

/** The long-press menu's first row, which starts picking rows. */
const SELECT = ":select"

/**
 * The browser's props, and one a phone adds: `refreshing` turns on pull to refresh. A pull sends
 * `RequestedRefresh`; keep `refreshing` true until the reload is done.
 */
export const RecordListNativeProps = /* @__PURE__ */ Schema.Struct({ ...RecordListProps.fields, refreshing: Schema.optional(Schema.Boolean) })
export const RecordListNativeEvents = /* @__PURE__ */ UiSchema.TaggedEnum({ ...RecordViewEvents, RequestedNewChoice: NewChoice, RequestedRefresh: {}, RequestedMore: {} })

const RecordListModel = Schema.Struct({
	selected: Schema.Array(Schema.String),
	/** a long press started picking rows; taps pick until the selection is cleared */
	selecting: Schema.Boolean,
	collapsed: Schema.Array(Schema.String),
	/** the chip whose choices are open: its record and field */
	picking: Schema.NullOr(Schema.Struct({ item: Schema.String, key: Schema.String })),
	/** edits asked for and not yet answered: the chips show them meanwhile */
	pending: Schema.Array(Edit),
	seq: Schema.Number,
	/** the long-press menu, with the app's `menu`: open, and on which row */
	menu: ContextMenuState,
	/** how many records the list held when it last asked for more; -1 before it asks */
	askedAt: Schema.optionalKey(Schema.Number),
})

/** Kinds a chip changes in place: a choice from a sheet, or a tick. */
const PICKED = new Set(["select", "person", "checkbox"])

/** Whether the chip for `property` on `item` changes here: the host answers edits, and nothing locks it. */
const editable = (props: typeof RecordListProps.Type, item: Item, property: Property) =>
	props.outcomes !== undefined && PICKED.has(property.kind) && item.locked === undefined && fieldLocked(property) === undefined && item.cells?.[property.key]?.locked === undefined

const styles = themed((t) => ({
	// a list that has a whole tablet to itself keeps to a reading measure, centered
	root: { flex: 1, minHeight: 0, width: "100%", maxWidth: t.density.prose, alignSelf: "center" },
	list: { flex: 1 },
	bar: {
		flexDirection: "row",
		flexWrap: "wrap",
		alignItems: "center",
		gap: t.space.sm,
		// the screen's gutter, in line with its large title
		paddingHorizontal: t.space.xl,
		paddingVertical: t.space.sm,
		borderBottomWidth: t.stroke.hairline,
		borderColor: t.color.line,
		backgroundColor: t.color.panel,
	},
	barText: { ...t.type.control, flex: 1, minWidth: 80, color: t.color.fg },
	notice: { ...t.type.body, color: t.color.muted, paddingHorizontal: t.space.xl, paddingVertical: t.space.sm },
	group: {
		flexDirection: "row",
		alignItems: "center",
		gap: t.space.sm,
		minHeight: t.density.row,
		paddingStart: t.space.xl,
		paddingEnd: t.space.sm,
		backgroundColor: t.color.sidebar,
		borderBottomWidth: t.stroke.hairline,
		borderColor: t.color.line,
	},
	groupToggle: { flex: 1, flexDirection: "row", alignItems: "center", gap: t.space.sm, minHeight: t.density.row },
	subGroup: { paddingStart: t.space.xxl + t.space.md },
	chevron: { width: 16, alignItems: "center" },
	closed: { transform: [{ rotate: "-90deg" }] },
	groupLabel: { ...t.type.control, fontWeight: t.weight.medium, color: t.color.fg, flexShrink: 1 },
	count: { ...t.type.meta, color: t.color.muted, fontVariant: ["tabular-nums"], flex: 1 },
	hiddenFooter: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: t.space.sm, minHeight: t.density.row, paddingHorizontal: t.space.xl, borderTopWidth: t.stroke.hairline, borderColor: t.color.line },
	hiddenText: { ...t.type.meta, color: t.color.muted, fontVariant: ["tabular-nums"] },
	row: {
		flexDirection: "row",
		alignItems: "center",
		gap: t.space.md,
		minHeight: t.density.listRow,
		paddingVertical: t.space.sm,
		paddingHorizontal: t.space.xl,
		backgroundColor: t.color.panel,
		borderBottomWidth: t.stroke.hairline,
		borderColor: t.color.line,
	},
	// selected like the browser's rows: the accent's wash
	rowSelected: { backgroundColor: alpha(t.color.accent, 0.08) },
	rowFresh: { backgroundColor: alpha(t.color.accent, 0.06) },
	pressed: { backgroundColor: t.color.hover },
	check: { width: 22, height: 22, borderRadius: t.corner.pill, borderWidth: t.stroke.control, borderColor: t.color.lineStrong, alignItems: "center", justifyContent: "center" },
	checkOn: { backgroundColor: t.color.accent, borderColor: t.color.accent },
	text: { flex: 1, minWidth: 0, gap: t.space.xs },
	titleLine: { flexDirection: "row", alignItems: "baseline", gap: t.space.sm },
	prefix: { ...t.type.meta, color: t.color.muted, fontVariant: ["tabular-nums"] },
	title: { ...t.type.body, fontSize: t.font.lg, fontWeight: t.weight.medium, color: t.color.fg, flexShrink: 1 },
	note: { ...t.type.body, color: t.color.muted },
	chips: { flexDirection: "row", flexWrap: "wrap", gap: t.space.xs },
	chip: { flexDirection: "row", alignItems: "center", maxWidth: "100%", gap: t.space.xs, paddingHorizontal: t.space.sm, paddingVertical: t.space.xxs, borderRadius: t.corner.tag, borderWidth: t.stroke.hairline, borderColor: t.color.line },
	chipText: { ...t.type.meta, color: t.color.muted, flexShrink: 1 },
	prose: { ...t.type.meta, color: t.color.muted },
	chipEmpty: { color: t.color.faint },
	chipError: { color: t.color.danger },
	chipPressed: { backgroundColor: t.color.hover },
	option: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.row, paddingHorizontal: t.space.md, borderRadius: t.corner.control },
	optionLabel: { ...t.type.control, fontSize: t.font.lg, color: t.color.fg, flex: 1, minWidth: 0 },
	options: { marginHorizontal: -t.space.md },
	pending: { opacity: 0.6 },
	fold: { width: 32, height: 32, marginEnd: -t.space.sm, borderRadius: t.corner.control, alignItems: "center", justifyContent: "center" },
} as const))

/** The view's order: its sort and grouping. */
const orderKey = (view: typeof RecordListProps.Type["view"]) => JSON.stringify([view?.sort ?? null, view?.groupBy ?? null, view?.subGroupBy ?? null])

export const RecordList = Native.component({
	name: "RecordList",
	props: RecordListNativeProps,
	model: RecordListModel,
	message: RecordListMessage,
	events: RecordListNativeEvents,
	reads: { locale: localeSource, theme: themeSource },
}).make({
	init: () => ({ selected: [], selecting: false, collapsed: [], picking: null, pending: [], seq: 0, menu: contextMenuClosed }),
	update: ($, message) => {
		const props = $.props
		const model = $.model
		const layout = layoutOf(props, model.collapsed)
		const selectable = props.selectable !== false
		const select = (next: ReadonlyArray<string>) => {
			const items = [...new Set(next)]
			return $.evolve({ selected: items, selecting: items.length > 0 }).emit(RecordListNativeEvents.Selected({ items }))
		}
		/** Asks for `value` in `key` on each row that doesn't hold it already; the picker closes. */
		const ask = (rows: ReadonlyArray<Item>, key: string, value: Value) => askEach(rows.map((record) => ({ record, value })), key)
		/** Asks for each row's own value in `key`, when it differs; the picker closes. */
		const askEach = (rows: ReadonlyArray<{ readonly record: Item; readonly value: Value }>, key: string) => {
			const property = props.fields.find((f) => f.key === key)
			const asks: Array<Edit> = []
			let seq = model.seq
			for (const { record, value } of rows) {
				if (property === undefined || !editable(props, record, property) || JSON.stringify(record.values[key] ?? null) === JSON.stringify(value)) continue
				asks.push({ request: `list.${record.id}.${key}.${seq}`, item: record.id, key, value })
				seq += 1
			}
			// answered requests drop out of the pending list as their outcomes arrive
			const open = model.pending.filter((p) => !(props.outcomes ?? []).some((o) => o.request === p.request && o._tag !== "Pending"))
			let step = $.evolve({ picking: null, seq, pending: [...open, ...asks] })
			for (const one of asks) step = step.emit(RecordListNativeEvents.RequestedEdit(one))
			return step
		}
		return RecordListMessage.match(message, {
			PressedRow: ({ item }) => {
				if (!layout.byId.has(item)) return $.model
				if (!model.selecting) return $.emit(RecordListNativeEvents.RequestedOpen({ item }))
				return select(model.selected.includes(item) ? model.selected.filter((id) => id !== item) : [...model.selected, item])
			},
			// with the app's menu, a long press opens it on the row; without, it starts picking rows
			LongPressedRow: ({ item }) =>
				!layout.byId.has(item)
					? $.model
					: props.menu !== undefined
						? $.evolve({ menu: { open: true, target: item, submenu: null } })
						: !selectable || model.selected.includes(item) ? $.model : select([...model.selected, item]),
			ChangedRowMenu: ({ menu }) => $.evolve({ menu }),
			PickedRowMenu: ({ item, event }) => {
				const closed = { menu: contextMenuClosed }
				if (event._tag === "RequestedPick" && event.value === SELECT) {
					return !selectable || model.selected.includes(item) ? $.evolve(closed) : select([...model.selected, item]).evolve(closed)
				}
				// a pick on a selected row applies to every selected row
				const rows = (model.selected.includes(item) ? model.selected : [item]).flatMap((id) => layout.byId.get(id) ?? [])
				const pick = recordMenuPick(event)
				const done = pick._tag === "Action" || pick.checked === undefined ? closed : {}
				if (pick._tag === "Action") return $.evolve(done).emit(RecordListNativeEvents.RequestedAction({ action: pick.action, items: rows.map((r) => r.id) }))
				const property = props.fields.find((f) => f.key === pick.key)
				if (property === undefined) return $.evolve(done)
				const edits = choiceEdits(property, rows, (record, key) => record.values[key] ?? null, pick)
				return askEach(edits.flatMap((e) => { const record = layout.byId.get(e.item); return record === undefined ? [] : [{ record, value: e.value }] }), pick.key).evolve(done)
			},
			ToggledGroup: ({ group }) => {
				const collapsed = model.collapsed.includes(group) ? model.collapsed.filter((g) => g !== group) : [...model.collapsed, group]
				// a fold can leave the list too short to scroll: ask for the next page now
				return asksMore(props, model.askedAt ?? -1)
					? $.evolve({ collapsed, askedAt: props.records.length }).emit(RecordListNativeEvents.RequestedMore())
					: $.evolve({ collapsed })
			},
			NearedEnd: () => (asksMore(props, model.askedAt ?? -1) ? $.evolve({ askedAt: props.records.length }).emit(RecordListNativeEvents.RequestedMore()) : $.model),
			PressedAction: ({ action }) => {
				const items = model.selected.filter((id) => layout.byId.has(id))
				return items.length === 0 || !(props.actions ?? []).some((a) => a.id === action) ? $.model : $.emit(RecordListNativeEvents.RequestedAction({ action, items }))
			},
			PressedClear: () => (model.selected.length === 0 && !model.selecting ? $.model : select([])),
			PressedCreate: ({ group }) => $.emit(createIn(layout, group)),
			PressedClearFilters: () => $.emit(RecordListNativeEvents.RequestedView({ view: unfiltered(props) })),
			PressedChip: ({ item, key }) => {
				const record = layout.byId.get(item)
				const property = props.fields.find((f) => f.key === key)
				if (record === undefined || property === undefined || !editable(props, record, property)) return $.model
				// a tick changes at once; a choice opens its sheet
				return property.kind === "checkbox" ? ask([record], key, record.values[key] !== true) : $.evolve({ picking: { item, key } })
			},
			PickedValue: ({ value }) => {
				const at = model.picking
				const record = at === null ? undefined : layout.byId.get(at.item)
				if (at === null || record === undefined) return $.evolve({ picking: null })
				// a pick on a selected row sets every selected row
				const rows = model.selected.includes(at.item) ? model.selected.flatMap((id) => layout.byId.get(id) ?? []) : [record]
				return ask(rows, at.key, value)
			},
			ClosedPicker: () => $.evolve({ picking: null }),
			PulledList: () => (props.refreshing === true ? $.model : $.emit(RecordListNativeEvents.RequestedRefresh())),
		})
	},
	view: (h, model) => {
		const props = h.props
		const theme = themeOf(h)
		const s = styles(theme)
		const locale = props.locale ?? localeRead(h)?.locale
		const layout = layoutOf(props, model.collapsed)
		const selected = model.selected.filter((id) => layout.byId.has(id))
		const notice = props.notice !== null && props.notice !== undefined && h.text.style(s.notice).prop("role", "status").prop("accessibilityLiveRegion", "polite").children(props.notice)

		if (props.loading === true) return h.view.style(s.root).children(SkeletonList(h, { label: props.label, shape: "rows", count: 6 }))

		// what the filter hides, and the way back: "41 issues hidden by filters · Clear filters"
		const hiddenCount = props.noun === undefined ? countLabel(h, layout.hidden, "record", locale) : formatCount(layout.hidden, props.noun.one, props.noun.other, locale)
		const filteredFooter =
			layout.hidden > 0 &&
			h.view.key("hidden").style(s.hiddenFooter).children(
				h.text.style(s.hiddenText).children(t(h, "recordList.hiddenByFilters", { count: hiddenCount })),
				Button(h, { label: t(h, "recordList.clearFilters"), size: "sm", emphasis: "ghost", onPress: RecordListMessage.PressedClearFilters() }),
			)

		if (layout.order.length === 0) {
			return h.view.style(s.root).children(
				notice,
				layout.hidden > 0
					? EmptyState(h, { title: t(h, "recordList.noneMatch") })
					: EmptyState(h, {
							title: props.empty?.title ?? "Nothing here",
							...(props.empty?.hint === undefined ? {} : { hint: props.empty.hint }),
							...(props.empty?.art === undefined ? {} : { art: props.empty.art }),
							...(props.empty?.create === undefined ? {} : { actions: Button(h, { label: props.empty.create, tone: "primary", onPress: RecordListMessage.PressedCreate({}) }) }),
						}),
				filteredFooter,
			)
		}

		const value = (item: Item, property: Property) => {
			const shown = shownEdit(model.pending, props.outcomes, item, property.key)
			return shown._tag === "Pending" ? shown.value : (item.values[property.key] ?? null)
		}
		const glyphOf = (property: Property, v: ReturnType<typeof value>) => (typeof v === "string" ? optionOf(property, v)?.glyph : undefined)

		const startMark = (item: Item, column: RecordListColumn, property: Property) => {
			const v = value(item, property)
			const glyph = glyphOf(property, v)
			return glyph !== undefined
				? h.view.key(property.key).prop("importantForAccessibility", "no-hide-descendants").children(GlyphView(h, glyph))
				: iconOnly(column) || isEmpty(v)
					? null
					: h.text.key(property.key).style(s.chipText).children(formatValue(property, v, locale))
		}
		const chip = (item: Item, column: RecordListColumn, property: Property) => {
			const v = value(item, property)
			// a value the app is writing, or couldn't, says so in place of the value
			const state = item.cells?.[property.key]
			if (state?.status === "generating" || state?.status === "error") {
				const words = state.status === "generating" ? (state.note ?? t(h, "recordList.writing")) : (state.note ?? t(h, "recordList.couldntWrite"))
				return h.view.key(property.key).style(s.chip).prop("accessibilityLabel", `${property.label}: ${words}`).prop("accessibilityState", a11yState({ busy: state.status === "generating" })).children(
					h.text.style({ ...s.chipText, ...(state.status === "error" ? s.chipError : s.chipEmpty) }).prop("numberOfLines", 1).children(`${property.ai === undefined ? "" : "✦ "}${words}`),
				)
			}
			const canEdit = editable(props, item, property)
			if (isEmpty(v) && !canEdit) return null
			const glyph = glyphOf(property, v)
			const text = isEmpty(v) ? (property.empty ?? property.label) : formatValue(property, v, locale)
			const inner = [
				glyph !== undefined && GlyphView(h, glyph),
				!(iconOnly(column) && glyph !== undefined) && h.text.style({ ...s.chipText, ...(isEmpty(v) ? s.chipEmpty : {}) }).prop("numberOfLines", 1).children(text),
			]
			// a chip that changes in place is its own button: the row around it still opens the record
			return canEdit
				? Pressable(h, { onPress: RecordListMessage.PressedChip({ item: item.id, key: property.key }), props: { ...pressFeedback(s.chipPressed), hitSlop: 6 } })
					.key(property.key)
					.style(s.chip)
					.prop("role", property.kind === "checkbox" ? "checkbox" : "button")
					.prop("accessibilityLabel", `${property.label}: ${property.kind === "checkbox" ? "" : text}`.trim())
					.prop("accessibilityState", property.kind === "checkbox" ? { checked: v === true } : undefined)
					.prop("testID", `chip-${item.id}-${property.key}`)
					.children(...inner)
				: h.view.key(property.key).style(s.chip).children(...inner)
		}

		// a text value, such as an AI summary, reads as a sentence under the chips: in a chip it ran off the row
		const isProse = (item: Item, property: Property) => {
			const status = item.cells?.[property.key]?.status
			return property.kind === "text" && status !== "generating" && status !== "error" && !isEmpty(value(item, property))
		}
		const prose = (item: Item, property: Property) =>
			h.text.key(property.key).style(s.prose).prop("numberOfLines", 2).prop("testID", `prose-${item.id}-${property.key}`).children(`${property.ai === undefined ? "" : "✦ "}${formatValue(property, value(item, property), locale)}`)

		const row = (entry: Extract<Entry, { _tag: "Row" }>) => {
			const { item } = entry
			const on = selected.includes(item.id)
			const starts = layout.columns.filter((c) => c.column.at === "start")
			const ends = layout.columns.filter((c) => c.column.at !== "start")
			const chipEnds = ends.filter((c) => !isProse(item, c.property))
			const proseEnds = ends.filter((c) => isProse(item, c.property))
			// the words the row shows, in its order ("ENG-1 Crash on save, Todo, Bug, 3"), then what each
			// value is ("Status: Todo, Labels: Bug, Points: 3")
			const shownText = ({ column, property }: { readonly column: RecordListColumn; readonly property: Property }) => {
				const v = value(item, property)
				if (isEmpty(v) || (iconOnly(column) && glyphOf(property, v) !== undefined)) return []
				return [formatValue(property, v, locale)]
			}
			const pairs = layout.columns.flatMap(({ property }) => {
				const text = formatValue(property, value(item, property), locale)
				return text === "" ? [] : [`${property.label}: ${text}`]
			})
			const said = [
				[...starts.filter(({ property }) => glyphOf(property, value(item, property)) === undefined).flatMap(shownText), item.prefix === undefined ? item.title : `${item.prefix} ${item.title}`, item.note, ...ends.flatMap(shownText)].filter((x) => x !== undefined && x !== "").join(", "),
				pairs.length === 0 ? undefined : pairs.join(", "),
			].filter((x) => x !== undefined).join(". ")
			const busy = layout.columns.some(({ property }) => shownEdit(model.pending, props.outcomes, item, property.key)._tag === "Pending")
			return Pressable(h, {
				onPress: RecordListMessage.PressedRow({ item: item.id }),
				...(props.selectable === false ? {} : { onLongPress: RecordListMessage.LongPressedRow({ item: item.id }) }),
				props: { ...pressFeedback(s.pressed) },
			})
				.key(rowKey(item.id))
				.style({
					...s.row,
					...((item.depth ?? 0) > 0 ? { paddingStart: theme.space.xl + Math.min(5, item.depth ?? 0) * 20 } : {}),
					...(on ? s.rowSelected : props.fresh?.includes(item.id) === true ? s.rowFresh : {}),
					...(busy ? s.pending : {}),
				})
				.prop("role", model.selecting ? "checkbox" : "button")
				.prop("accessibilityLabel", said)
				.prop("accessibilityHint", item.locked)
				.prop("accessibilityState", model.selecting ? { checked: on } : on ? { selected: true } : undefined)
				.prop("testID", `record-${item.id}`)
				.children(
					model.selecting && h.view.style({ ...s.check, ...(on ? s.checkOn : {}) }).children(on && Icon(h, "check", { size: 14, color: theme.color.accentFg })),
					starts.map((c) => startMark(item, c.column, c.property)),
					h.view.style(s.text).children(
						h.view.style(s.titleLine).children(
							item.prefix !== undefined && h.text.style(s.prefix).children(item.prefix),
							h.text.style(s.title).prop("numberOfLines", 1).children(item.title),
						),
						item.note !== undefined && h.text.style(s.note).prop("numberOfLines", 1).children(item.note),
						chipEnds.length > 0 && h.view.style(s.chips).children(chipEnds.map((c) => chip(item, c.column, c.property))),
						...proseEnds.map((c) => prose(item, c.property)),
					),
					// a parent's fold toggle, at the end as a phone's outlines have it, so every title starts at the edge
					entry.children !== undefined && entry.children > 0 &&
						Pressable(h, { onPress: RecordListMessage.ToggledGroup({ group: foldKey(item.id) }), props: { ...pressFeedback(s.chipPressed) } })
							.style(s.fold)
							.prop("role", "button")
							.prop("hitSlop", { top: 10, bottom: 10, left: 10, right: 10 })
							.prop("accessibilityLabel", t(h, entry.folded === true ? "recordList.showSubItems" : "recordList.hideSubItems", { count: formatNumber(entry.children, locale) }))
							.prop("accessibilityState", a11yState({ expanded: entry.folded !== true }))
							.prop("testID", `fold-${item.id}`)
							.children(h.view.style(entry.folded === true ? s.closed : {}).children(Icon(h, "chevronDown", { size: 14, color: theme.color.muted }))),
				)
		}

		const group = (entry: Extract<Entry, { _tag: "Group" }>) =>
			h.view.key(groupKey(entry.group.value)).style({ ...s.group, ...(entry.depth === 2 ? s.subGroup : {}) }).children(
				Pressable(h, { onPress: RecordListMessage.ToggledGroup({ group: entry.group.value }), props: { ...pressFeedback(s.pressed) } })
					.style(s.groupToggle)
					.prop("role", "button")
					.prop("accessibilityLabel", `${entry.group.label}, ${entry.whole !== undefined ? formatNumber(entry.whole, locale) : entry.total === undefined ? formatNumber(entry.group.items.length, locale) : t(h, "recordList.shownOfTotal", { shown: formatNumber(entry.group.items.length, locale), total: formatNumber(entry.total, locale) })}`)
					.prop("accessibilityState", a11yState({ expanded: !entry.collapsed }))
					.children(
						h.view.style({ ...s.chevron, ...(entry.collapsed ? s.closed : {}) }).children(Icon(h, "chevronDown", { size: 14, color: theme.color.muted })),
						entry.group.glyph !== undefined && h.view.prop("importantForAccessibility", "no-hide-descendants").children(GlyphView(h, entry.group.glyph)),
						h.text.style(s.groupLabel).prop("numberOfLines", 1).children(entry.group.label),
						h.text.style(s.count).children(entry.whole !== undefined ? formatNumber(entry.whole, locale) : entry.total === undefined ? formatNumber(entry.group.items.length, locale) : `${formatNumber(entry.group.items.length, locale)} / ${formatNumber(entry.total, locale)}`),
					),
				props.create !== undefined &&
					Button(h, {
						label: t(h, "recordList.createInLabel", { create: props.create, label: entry.group.label }),
						iconOnly: true,
						size: "sm",
						emphasis: "ghost",
						icon: Icon(h, "plus", { size: 16, color: theme.color.muted }),
						onPress: RecordListMessage.PressedCreate({ group: entry.group.value }),
					}),
			)

		// the open chip's choices, in a sheet from the bottom; a pick asks, and closes it
		const picker = () => {
			const at = model.picking
			const record = at === null ? undefined : layout.byId.get(at.item)
			const property = at === null ? undefined : props.fields.find((f) => f.key === at.key)
			const current = record === undefined || property === undefined ? null : value(record, property)
			const choices = property === undefined ? [] : [...(property.options ?? []), { value: null, label: property.empty ?? `No ${property.label.toLowerCase()}` }]
			return Sheet(h, {
				key: "picker",
				open: record !== undefined && property !== undefined,
				title: property?.label ?? "",
				...(record === undefined ? {} : { description: record.title }),
				onOpenChange: (open) => (open ? undefined : RecordListMessage.ClosedPicker()),
				children: [h.view.style(s.options).prop("role", "radiogroup").prop("accessibilityLabel", property?.label).children(choices.map((o) => {
					const on = (current ?? null) === o.value
					return Pressable(h, { onPress: RecordListMessage.PickedValue({ value: o.value }), props: { ...pressFeedback(s.pressed) } })
						.key(o.value ?? "")
						.style(s.option)
						.prop("role", "radio")
						.prop("accessibilityLabel", o.label)
						.prop("accessibilityState", a11yState({ checked: on }))
						.children(
							"glyph" in o && o.glyph !== undefined && h.view.prop("importantForAccessibility", "no-hide-descendants").children(GlyphView(h, o.glyph)),
							h.text.style(s.optionLabel).prop("numberOfLines", 1).children(o.label),
							on && Icon(h, "check", { size: 18, color: theme.color.accent }),
						)
				}))],
			})
		}

		const drawn = (entry: Entry) => (entry._tag === "Group" ? group(entry) : row(entry))

		// the long-press menu: "Select" first, then the fields' choices and the app's entries
		const menuRecord = model.menu.target === null ? undefined : layout.byId.get(model.menu.target)
		const menuEntries: ReadonlyArray<MenuEntry> = props.menu === undefined || menuRecord === undefined
			? []
			: [
					...(props.selectable === false || selected.includes(menuRecord.id) ? [] : [{ _tag: "Item" as const, value: SELECT, label: t(h, "recordList.select") }, { _tag: "Separator" as const }]),
					...recordMenuEntries({
						fields: props.fields,
						shortcuts: props.shortcuts ?? [],
						menu: props.menu,
						targets: (selected.includes(menuRecord.id) ? selected : [menuRecord.id]).flatMap((id) => layout.byId.get(id) ?? []),
						shown: (record, key) => record.values[key] ?? null,
					}),
				]

		const compactActions = () => {
			const actions = props.actions ?? []
			const rest = props.menu === undefined || selected[0] === undefined ? [] : recordMenuEntries({ fields: props.fields, shortcuts: props.shortcuts ?? [], menu: props.menu, targets: selected.flatMap((id) => layout.byId.get(id) ?? []), shown: (record, key) => record.values[key] ?? null })
			const only1 = rest.length === 0 && actions.length === 1 ? actions[0]! : undefined
			if (only1 !== undefined)
				return Button(h, { label: only1.label, size: "sm", tone: only1.tone ?? "neutral", emphasis: "outline", ...(selected.length === 0 ? { disabled: true } : { onPress: RecordListMessage.PressedAction({ action: only1.id }) }) }).key(only1.id)
			const entries: ReadonlyArray<MenuEntry> = [
				...actions.map((a): MenuEntry => ({ _tag: "Item", value: `${BAR_ACTION}${a.id}`, label: a.label, ...(a.tone === "danger" ? { tone: "danger" as const } : {}) })),
				...(actions.length > 0 && rest.length > 0 ? [{ _tag: "Separator" } as const] : []),
				...rest,
			]
			const pick = (event: typeof MenuEvents.Type) =>
				event._tag === "RequestedPick" && event.value.startsWith(BAR_ACTION)
					? RecordListMessage.PressedAction({ action: event.value.slice(BAR_ACTION.length) })
					: selected[0] === undefined
						? undefined
						: RecordListMessage.PickedRowMenu({ item: selected[0], event })
			return (
				entries.length > 0 &&
				Menu(h, {
					key: "actions",
					props: { label: tBar(h, "selectionBar.actions"), emphasis: "outline", size: "sm", entries, ...(selected.length === 0 ? { disabled: true } : {}) },
					onEmit: {
						RequestedPick: ({ value }) => pick(MenuEvents.RequestedPick({ value })),
						RequestedToggle: ({ value, checked }) => pick(MenuEvents.RequestedToggle({ value, checked })),
						RequestedPickRadio: ({ group, value }) => pick(MenuEvents.RequestedPickRadio({ group, value })),
					},
				})
			)
		}

		const screen = h.view.style(s.root).children(
			model.selecting &&
				h.view.style(s.bar).prop("role", "toolbar").prop("accessibilityLabel", t(h, "recordList.labelSelectedRows", { label: props.label })).children(
					h.text.style(s.barText).prop("accessibilityLiveRegion", "polite").children(t(h, "recordList.sizeSelected", { size: formatNumber(selected.length, locale) })),
					// calm by default: one Actions menu of the app's actions and every other change
					props.selectionBar !== "full" && compactActions(),
					props.selectionBar === "full" && (props.actions ?? []).map((a) =>
						Button(h, { label: a.label, size: "sm", tone: a.tone ?? "neutral", emphasis: a.tone === "danger" ? "soft" : "outline", ...(selected.length === 0 ? { disabled: true } : { onPress: RecordListMessage.PressedAction({ action: a.id }) }) }).key(a.id),
					),
					props.selectionBar === "full" && props.menu !== undefined && selected[0] !== undefined &&
						Menu(h, {
							key: "more",
							props: {
								label: t(h, "recordList.moreActions"),
								iconOnly: true,
								emphasis: "ghost",
								size: "sm",
								entries: recordMenuEntries({ fields: props.fields, shortcuts: props.shortcuts ?? [], menu: props.menu, targets: selected.flatMap((id) => layout.byId.get(id) ?? []), shown: (record, key) => record.values[key] ?? null }),
							},
							onEmit: {
								RequestedPick: ({ value }) => RecordListMessage.PickedRowMenu({ item: selected[0]!, event: MenuEvents.RequestedPick({ value }) }),
								RequestedToggle: ({ value, checked }) => RecordListMessage.PickedRowMenu({ item: selected[0]!, event: MenuEvents.RequestedToggle({ value, checked }) }),
								RequestedPickRadio: ({ group, value }) => RecordListMessage.PickedRowMenu({ item: selected[0]!, event: MenuEvents.RequestedPickRadio({ group, value }) }),
							},
						}),
					Button(h, { label: t(h, "recordList.clear"), size: "sm", emphasis: "ghost", onPress: RecordListMessage.PressedClear() }),
				),
			notice,
			VirtualList(h, {
				// a new order starts at the top, rather than keeping the row that was first in view
				key: orderKey(props.view),
				props: { keys: layout.keys, itemSize: props.rowHeight ?? 56, initialCount: 20, overscan: 6 },
				// the app holds more records: ask for them before the reader reaches the last row
				onEmit: only({ Scrolled: ({ last, atEnd }) => (props.more === true && nearEnd(last, atEnd, layout.keys.length) ? RecordListMessage.NearedEnd() : undefined) }),
				view: (list) =>
					list
						.list(h.scroll.style(s.list).prop("accessibilityLabel", props.label))
						.children(
							props.refreshing === undefined ? null : PullToRefresh(h, { refreshing: props.refreshing, onRefresh: RecordListMessage.PulledList() }),
							...list.items.map((index) => list.item({ element: drawn(layout.entries[index]!), index })),
						),
			}),
			filteredFooter,
			picker(),
		)
		return props.menu === undefined
			? screen
			: ContextMenu(h, {
					key: "row-menu",
					state: model.menu,
					onStateChange: (menu) => RecordListMessage.ChangedRowMenu({ menu }),
					entries: menuEntries,
					title: menuRecord === undefined ? undefined : selected.includes(menuRecord.id) && selected.length > 1 ? t(h, "recordList.sizeSelected", { size: formatNumber(selected.length, locale) }) : recordName(menuRecord),
					onSelect: (event, target) => (target === null ? undefined : RecordListMessage.PickedRowMenu({ item: target, event })),
					fill: true,
					view: () => screen,
				})
	},
})
