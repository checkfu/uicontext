import { Pressable } from "@effect/ui-native/kit/Pressable"
import { VirtualList } from "@effect/ui-native/kit/VirtualList"
import * as Native from "@effect/ui-native/Native"
import { UiSchema } from "effect/ui"
import { Schema } from "effect"
import { formatNumber } from "../domain/Format.ts"
import type { Item, Property } from "../domain/Record.ts"
import { formatValue, isEmpty, optionOf, shownEdit } from "../domain/RecordQuery.ts"
import { labels, localeRead } from "../locale/labels.ts"
import { localeSource } from "../locale/key.ts"
import { recordListLabels } from "../locale/en/recordList.ts"
import { createIn, type Entry, groupKey, iconOnly, layoutOf, type RecordListColumn, RecordListEvents, RecordListProps, rowKey } from "../RecordList.core.ts"
import { themeSource } from "../theme/key.ts"
import { Button } from "./Button.ts"
import { EmptyState } from "./EmptyState.ts"
import { GlyphView } from "./Glyph.ts"
import { Icon } from "./Icon.ts"
import { SkeletonList } from "./Skeleton.ts"
import { alpha, themed, themeOf } from "./Theme.ts"

export { RecordListColumn, RecordListEvents, RecordListProps } from "../RecordList.core.ts"

const { t } = labels(recordListLabels)

// Record List on a phone: grouped, sorted rows of records, filtered by the view, as the browser's
// (../RecordList.core.ts). A tap opens a record; a long press starts selecting, and then taps add
// and remove rows while a bar offers the view's actions for them. A group header folds its rows
// away, and with `create` adds a record in that group. Only the rows on screen are drawn, so ten
// thousand cost what forty do. Fields are edited on the record's own screen (Record Detail).
//
//   RecordList(h, { props: { label: "Issues", records, fields, view }, onEmit: { RequestedOpen: ({ item }) => ..., Selected: ..., ... } })

const RecordListMessage = UiSchema.TaggedEnum({
	PressedRow: { item: Schema.String },
	LongPressedRow: { item: Schema.String },
	ToggledGroup: { group: Schema.String },
	PressedAction: { action: Schema.String },
	PressedClear: {},
	PressedCreate: { group: Schema.optional(Schema.String) },
})

const RecordListModel = Schema.Struct({
	selected: Schema.Array(Schema.String),
	/** a long press started picking rows; taps pick until the selection is cleared */
	selecting: Schema.Boolean,
	collapsed: Schema.Array(Schema.String),
})

const styles = themed((t) => ({
	// a list that has a whole tablet to itself keeps to a reading measure, centered
	root: { flex: 1, minHeight: 0, width: "100%", maxWidth: t.density.prose, alignSelf: "center" },
	list: { flex: 1 },
	bar: {
		flexDirection: "row",
		flexWrap: "wrap",
		alignItems: "center",
		gap: t.space.sm,
		paddingHorizontal: t.space.lg,
		paddingVertical: t.space.sm,
		borderBottomWidth: t.stroke.hairline,
		borderColor: t.color.line,
		backgroundColor: t.color.panel,
	},
	barText: { ...t.type.control, flex: 1, minWidth: 80, color: t.color.fg },
	notice: { ...t.type.body, color: t.color.muted, paddingHorizontal: t.space.lg, paddingVertical: t.space.sm },
	group: {
		flexDirection: "row",
		alignItems: "center",
		gap: t.space.sm,
		minHeight: t.density.row,
		paddingStart: t.space.lg,
		paddingEnd: t.space.sm,
		backgroundColor: t.color.sidebar,
		borderBottomWidth: t.stroke.hairline,
		borderColor: t.color.line,
	},
	groupToggle: { flex: 1, flexDirection: "row", alignItems: "center", gap: t.space.sm, minHeight: t.density.row },
	subGroup: { paddingStart: t.space.xxl + t.space.md },
	chevron: { width: 16, alignItems: "center" },
	closed: { transform: [{ rotate: "-90deg" }] },
	groupLabel: { ...t.type.control, fontWeight: t.weight.semibold, color: t.color.fg, flexShrink: 1 },
	count: { ...t.type.meta, color: t.color.muted, fontVariant: ["tabular-nums"], flex: 1 },
	row: {
		flexDirection: "row",
		alignItems: "center",
		gap: t.space.md,
		minHeight: 56,
		paddingVertical: t.space.sm,
		paddingHorizontal: t.space.lg,
		backgroundColor: t.color.panel,
		borderBottomWidth: t.stroke.hairline,
		borderColor: t.color.line,
	},
	rowSelected: { backgroundColor: t.color.selected },
	rowFresh: { backgroundColor: alpha(t.color.accent, 0.06) },
	pressed: { backgroundColor: t.color.hover },
	check: { width: 22, height: 22, borderRadius: 11, borderWidth: t.stroke.control, borderColor: t.color.lineStrong, alignItems: "center", justifyContent: "center" },
	checkOn: { backgroundColor: t.color.accent, borderColor: t.color.accent },
	text: { flex: 1, minWidth: 0, gap: t.space.xs },
	titleLine: { flexDirection: "row", alignItems: "baseline", gap: t.space.sm },
	prefix: { ...t.type.meta, color: t.color.muted, fontVariant: ["tabular-nums"] },
	title: { ...t.type.body, fontSize: t.font.lg, color: t.color.fg, flexShrink: 1 },
	note: { ...t.type.body, color: t.color.muted },
	chips: { flexDirection: "row", flexWrap: "wrap", gap: t.space.xs },
	chip: { flexDirection: "row", alignItems: "center", gap: t.space.xs, paddingHorizontal: t.space.sm, paddingVertical: 2, borderRadius: t.corner.tag, borderWidth: t.stroke.hairline, borderColor: t.color.line },
	chipText: { ...t.type.meta, color: t.color.muted },
	pending: { opacity: 0.6 },
} as const))

export const RecordList = Native.component({
	name: "RecordList",
	props: RecordListProps,
	model: RecordListModel,
	message: RecordListMessage,
	events: RecordListEvents,
	reads: { locale: localeSource, theme: themeSource },
}).make({
	init: () => ({ selected: [], selecting: false, collapsed: [] }),
	update: ($, message) => {
		const props = $.props
		const model = $.model
		const layout = layoutOf(props, model.collapsed)
		const selectable = props.selectable !== false
		const select = (next: ReadonlyArray<string>) => {
			const items = [...new Set(next)]
			return $.evolve({ selected: items, selecting: items.length > 0 }).emit(RecordListEvents.Selected({ items }))
		}
		return RecordListMessage.match(message, {
			PressedRow: ({ item }) => {
				if (!layout.byId.has(item)) return $.model
				if (!model.selecting) return $.emit(RecordListEvents.RequestedOpen({ item }))
				return select(model.selected.includes(item) ? model.selected.filter((id) => id !== item) : [...model.selected, item])
			},
			LongPressedRow: ({ item }) => (!selectable || !layout.byId.has(item) || model.selected.includes(item) ? $.model : select([...model.selected, item])),
			ToggledGroup: ({ group }) =>
				$.evolve({ collapsed: model.collapsed.includes(group) ? model.collapsed.filter((g) => g !== group) : [...model.collapsed, group] }),
			PressedAction: ({ action }) => {
				const items = model.selected.filter((id) => layout.byId.has(id))
				return items.length === 0 || !(props.actions ?? []).some((a) => a.id === action) ? $.model : $.emit(RecordListEvents.RequestedAction({ action, items }))
			},
			PressedClear: () => (model.selected.length === 0 && !model.selecting ? $.model : select([])),
			PressedCreate: ({ group }) => $.emit(createIn(layout, group)),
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

		if (layout.order.length === 0) {
			return h.view.style(s.root).children(
				notice,
				EmptyState(h, {
					title: props.empty?.title ?? "Nothing here",
					...(props.empty?.hint === undefined ? {} : { hint: props.empty.hint }),
					...(props.empty?.create === undefined ? {} : { actions: Button(h, { label: props.empty.create, tone: "primary", onPress: RecordListMessage.PressedCreate({}) }) }),
				}),
			)
		}

		const value = (item: Item, property: Property) => {
			const shown = shownEdit([], props.outcomes, item, property.key)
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
			if (isEmpty(v)) return null
			const glyph = glyphOf(property, v)
			return h.view.key(property.key).style(s.chip).children(
				glyph !== undefined && GlyphView(h, glyph),
				!(iconOnly(column) && glyph !== undefined) && h.text.style(s.chipText).prop("numberOfLines", 1).children(formatValue(property, v, locale)),
			)
		}

		const row = (item: Item) => {
			const on = selected.includes(item.id)
			const starts = layout.columns.filter((c) => c.column.at === "start")
			const ends = layout.columns.filter((c) => c.column.at !== "start")
			const said = [
				item.prefix === undefined ? item.title : `${item.prefix} ${item.title}`,
				...layout.columns.flatMap(({ property }) => {
					const text = formatValue(property, value(item, property), locale)
					return text === "" ? [] : [`${property.label}: ${text}`]
				}),
			].join(", ")
			const busy = layout.columns.some(({ property }) => shownEdit([], props.outcomes, item, property.key)._tag === "Pending")
			return Pressable(h, {
				onPress: RecordListMessage.PressedRow({ item: item.id }),
				...(props.selectable === false ? {} : { onLongPress: RecordListMessage.LongPressedRow({ item: item.id }) }),
				props: { pressedStyle: s.pressed },
			})
				.key(rowKey(item.id))
				.style({ ...s.row, ...(on ? s.rowSelected : props.fresh?.includes(item.id) === true ? s.rowFresh : {}), ...(busy ? s.pending : {}) })
				.prop("role", model.selecting ? "checkbox" : "button")
				.prop("accessibilityLabel", said)
				.prop("accessibilityHint", item.locked ?? item.note)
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
						ends.length > 0 && h.view.style(s.chips).children(ends.map((c) => chip(item, c.column, c.property))),
					),
				)
		}

		const group = (entry: Extract<Entry, { _tag: "Group" }>) =>
			h.view.key(groupKey(entry.group.value)).style({ ...s.group, ...(entry.depth === 2 ? s.subGroup : {}) }).children(
				Pressable(h, { onPress: RecordListMessage.ToggledGroup({ group: entry.group.value }), props: { pressedStyle: s.pressed } })
					.style(s.groupToggle)
					.prop("role", "button")
					.prop("accessibilityLabel", `${entry.group.label}, ${formatNumber(entry.group.items.length, locale)}`)
					.prop("accessibilityState", { expanded: !entry.collapsed })
					.children(
						h.view.style({ ...s.chevron, ...(entry.collapsed ? s.closed : {}) }).children(Icon(h, "chevronDown", { size: 14, color: theme.color.muted })),
						entry.group.glyph !== undefined && h.view.prop("importantForAccessibility", "no-hide-descendants").children(GlyphView(h, entry.group.glyph)),
						h.text.style(s.groupLabel).prop("numberOfLines", 1).children(entry.group.label),
						h.text.style(s.count).children(formatNumber(entry.group.items.length, locale)),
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

		const drawn = (entry: Entry) => (entry._tag === "Group" ? group(entry) : row(entry.item))

		return h.view.style(s.root).children(
			model.selecting &&
				h.view.style(s.bar).prop("role", "toolbar").prop("accessibilityLabel", t(h, "recordList.labelSelectedRows", { label: props.label })).children(
					h.text.style(s.barText).prop("accessibilityLiveRegion", "polite").children(t(h, "recordList.sizeSelected", { size: formatNumber(selected.length, locale) })),
					(props.actions ?? []).map((a) =>
						Button(h, { label: a.label, size: "sm", tone: a.tone ?? "neutral", emphasis: a.tone === "danger" ? "soft" : "outline", ...(selected.length === 0 ? { disabled: true } : { onPress: RecordListMessage.PressedAction({ action: a.id }) }) }).key(a.id),
					),
					Button(h, { label: t(h, "recordList.clear"), size: "sm", emphasis: "ghost", onPress: RecordListMessage.PressedClear() }),
				),
			notice,
			VirtualList(h, {
				props: { keys: layout.keys, itemSize: props.rowHeight ?? 56, initialCount: 20, overscan: 6 },
				view: (list) =>
					list
						.list(h.scroll.style(s.list).prop("accessibilityLabel", props.label))
						.children(list.items.map((index) => list.item({ element: drawn(layout.entries[index]!), index }))),
			}),
		)
	},
})
