import { Pan } from "@effect/ui-native/kit/Pan"
import { Pressable } from "@effect/ui-native/kit/Pressable"
import { VirtualList } from "@effect/ui-native/kit/VirtualList"
import * as Native from "@effect/ui-native/Native"
import { UiSchema } from "effect/ui"
import { Schema } from "effect"
import type { Item } from "../domain/Record.ts"
import { Edit, formatDate, optionOf, prunePending, refusals, shownEdit } from "../domain/RecordQuery.ts"
import { labels, localeRead } from "../locale/labels.ts"
import { localeSource } from "../locale/key.ts"
import { timelineLabels } from "../locale/en/timeline.ts"
import { makeRequestNonce } from "../RequestNonce.ts"
import { themeSource } from "../theme/key.ts"
import {
	dateEdits,
	dayOf,
	firstSpan,
	isoOf,
	linkTargetAt,
	lockedReason,
	rowsOf,
	shiftedRange,
	spanOf,
	TimelineDrag,
	TimelineEvents,
	TimelineLink,
	TimelineProps,
	TimelineScale,
	timelineDates,
	timelineTicks,
	todayRange,
} from "../Timeline.core.ts"
import { Button } from "./Button.ts"
import { GlyphView } from "./Glyph.ts"
import { PathIcon } from "./Icon.ts"
import { SegmentedControl } from "./SegmentedControl.ts"
import { alpha, themed, themeOf, pressFeedback, lineOf } from "./Theme.ts"
import { a11yState } from "./AccessibilityState.ts"

export { TimelineDependency, TimelineEvents, TimelineMilestone, TimelineProps } from "../Timeline.core.ts"

const { t } = labels(timelineLabels)

// Timeline on a phone: bars over time, one row per record, between two date fields, as the
// browser's (../Timeline.core.ts). The range fits the screen's width: Earlier and Later page
// through it, and the scale picks the ticks. A tap opens a record; dragging a bar moves it, and on
// release each changed date is a request, so a refusal puts the bar back with the reason. A screen
// reader moves a bar a day at a time with its actions. Only the rows on screen are drawn. With
// `linkable`, the dot past a bar's end drags out a new dependency: drop it on the row it blocks.
//
//   Timeline(h, { props: { label: "Projects", records, fields, from, to, today }, onEmit: { RequestedEdit: ..., RequestedOpen: ..., RequestedRange: ..., RequestedScale: ... } })

const TimelineMessage = UiSchema.TaggedEnum({
	Measured: { width: Schema.Number },
	PressedBar: { item: Schema.String },
	Grabbed: { item: Schema.String },
	Dragged: { dx: Schema.Number },
	Released: {},
	Cancelled: {},
	/** a screen reader's action: a day earlier or later, or a day longer or shorter */
	Nudged: { item: Schema.String, start: Schema.Number, end: Schema.Number },
	PressedSchedule: { item: Schema.String },
	PressedShift: { by: Schema.Literals([1, -1]) },
	PressedToday: {},
	PickedScale: { scale: TimelineScale },
	Dismissed: { request: Schema.String },
	GrabbedLink: { item: Schema.String },
	DraggedLink: { dy: Schema.Number },
	ReleasedLink: {},
	CancelledLink: {},
})

const TimelineModel = Schema.Struct({
	nonce: Schema.String,
	seq: Schema.Number,
	pending: Schema.Array(Edit),
	dismissed: Schema.Array(Schema.String),
	drag: Schema.NullOr(TimelineDrag),
	/** the track's width, once laid out */
	width: Schema.Number,
	/** a dependency being drawn from a bar's dot */
	link: Schema.optional(Schema.NullOr(TimelineLink)),
})

const ROW = 60
const PREV = "M10 3 5 8l5 5"
const NEXT = "m6 3 5 5-5 5"

/** the width of the day a moving edge lands on, on the axis */
const EDGE_LABEL = 64

const styles = themed((t) => ({
	root: { flex: 1, minHeight: 0 },
	toolbar: { gap: t.space.sm, paddingHorizontal: t.space.lg, paddingVertical: t.space.sm, borderBottomWidth: t.stroke.hairline, borderColor: t.color.line },
	toolRow: { flexDirection: "row", alignItems: "center", gap: t.space.xs },
	range: { ...t.type.control, flex: 1, color: t.color.fg, fontVariant: ["tabular-nums"] },
	axis: { height: 28, marginHorizontal: t.space.lg, borderBottomWidth: t.stroke.hairline, borderColor: t.color.line },
	tick: { position: "absolute", top: 6, ...t.type.meta, color: t.color.muted, fontVariant: ["tabular-nums"] },
	edgeDay: {
		position: "absolute",
		top: 3,
		width: EDGE_LABEL,
		...t.type.meta,
		lineHeight: lineOf(t, "prose", t.font.meta),
		textAlign: "center",
		overflow: "hidden",
		borderRadius: t.corner.pill,
		backgroundColor: t.color.accent,
		color: t.color.accentFg,
		fontVariant: ["tabular-nums"],
	},
	tickStrong: { color: t.color.fg, fontWeight: t.weight.semibold },
	list: { flex: 1 },
	row: { height: ROW, justifyContent: "center", gap: t.space.xs, paddingHorizontal: t.space.lg, borderBottomWidth: t.stroke.hairline, borderColor: t.color.line },
	title: { flexDirection: "row", alignItems: "center", gap: t.space.xs },
	prefix: { ...t.type.meta, color: t.color.muted, fontVariant: ["tabular-nums"] },
	titleText: { ...t.type.body, color: t.color.fg, flexShrink: 1 },
	track: { height: 22 },
	bar: { position: "absolute", top: 0, height: 22, minWidth: 8, borderRadius: t.corner.control, borderCurve: "continuous", borderWidth: t.stroke.hairline, flexDirection: "row", alignItems: "center", paddingHorizontal: t.space.xs, overflow: "hidden" },
	barText: { ...t.type.meta, color: t.color.fg, fontVariant: ["tabular-nums"] },
	locked: { opacity: 0.6 },
	pending: { opacity: 0.6 },
	refused: { borderColor: t.color.danger },
	pressed: { opacity: t.state.pressed },
	today: { position: "absolute", top: 0, bottom: 0, width: 2, backgroundColor: t.color.danger },
	milestone: { position: "absolute", top: 0, bottom: 0, width: 1, backgroundColor: t.color.lineStrong },
	undated: { ...t.type.meta, color: t.color.muted },
	schedule: { ...t.type.meta, color: t.color.accent, fontWeight: t.weight.semibold },
	// the dot past a bar's end that drags out a new dependency; its grip is wider than it draws
	linkDot: { position: "absolute", top: (22 - 12) / 2, width: 12, height: 12, borderRadius: t.corner.pill, borderWidth: t.stroke.control, borderColor: t.color.accent, backgroundColor: t.color.panel },
	linkDotOn: { backgroundColor: t.color.accent },
	linkTarget: { borderColor: t.color.accent, borderWidth: t.stroke.control },
	refusal: { flexDirection: "row", alignItems: "center", gap: t.space.sm, paddingHorizontal: t.space.lg, paddingVertical: t.space.xs },
	refusalText: { ...t.type.body, flex: 1, color: t.color.danger },
} as const))

export const Timeline = Native.component({
	name: "Timeline",
	props: TimelineProps,
	model: TimelineModel,
	message: TimelineMessage,
	events: TimelineEvents,
	reads: { locale: localeSource, theme: themeSource },
	restore: (model) => ({ ...model, nonce: makeRequestNonce(), drag: null, link: null }),
}).make({
	init: () => ({ nonce: makeRequestNonce(), seq: 0, pending: [], dismissed: [], drag: null, width: 0 }),
	update: ($, message) => {
		const props = $.props
		const model = $.model
		const pending = prunePending(model.pending, props.records, props.outcomes, model.dismissed)
		const rows = rowsOf(props)
		const first = dayOf(props.from)
		const days = Math.max(first, dayOf(props.to)) - first + 1
		const dayWidth = model.width > 0 ? model.width / days : 1

		const setDates = (id: string, start: number, end: number) => {
			const item = rows.find((i) => i.id === id)
			if (item === undefined || lockedReason(props, item) !== undefined) return $.evolve({ drag: null })
			const { edits, seq } = dateEdits(props, pending, (n) => `${model.nonce}.${n}`, model.seq, item, isoOf(start), isoOf(end))
			if (edits.length === 0) return $.evolve({ drag: null })
			let step = $.evolve({ drag: null, seq, pending: [...pending, ...edits] })
			for (const e of edits) step = step.emit(TimelineEvents.RequestedEdit(e))
			return step
		}
		const dated = (item: Item) => spanOf(model, props, item) !== null
		const editable = (id: string) => {
			const item = rows.find((i) => i.id === id)
			return item !== undefined && lockedReason(props, item) === undefined ? item : undefined
		}

		return TimelineMessage.match(message, {
			Measured: ({ width }) => (width === model.width ? $.model : $.evolve({ width })),
			PressedBar: ({ item }) => (rows.some((i) => i.id === item) ? $.emit(TimelineEvents.RequestedOpen({ item })) : $.model),
			Grabbed: ({ item }) => (editable(item) === undefined ? $.model : $.evolve({ drag: { item, mode: "move", x: 0, days: 0 } })),
			Dragged: ({ dx }) => {
				if (model.drag === null) return $.model
				const moved = Math.round(dx / dayWidth)
				return moved === model.drag.days ? $.model : $.evolve({ drag: { ...model.drag, days: moved } })
			},
			Released: () => {
				const drag = model.drag
				const item = drag === null ? undefined : rows.find((i) => i.id === drag.item)
				const span = item === undefined ? null : spanOf(model, props, item)
				return drag === null || drag.days === 0 || span === null ? $.evolve({ drag: null }) : setDates(drag.item, span.start, span.end)
			},
			Cancelled: () => (model.drag === null ? $.model : $.evolve({ drag: null })),
			Nudged: ({ item, start, end }) => (start > end ? $.model : setDates(item, start, end)),
			PressedSchedule: ({ item }) => {
				const row = editable(item)
				if (row === undefined || spanOf(model, props, row) !== null) return $.model
				const { start, end } = firstSpan(props)
				return setDates(item, start, end)
			},
			PressedShift: ({ by }) => $.emit(shiftedRange(props, by)),
			PressedToday: () => {
				const range = todayRange(props)
				return range === undefined ? $.model : $.emit(range)
			},
			PickedScale: ({ scale }) => ((props.scale ?? "week") === scale ? $.model : $.emit(TimelineEvents.RequestedScale({ scale }))),
			Dismissed: ({ request }) => $.evolve({ dismissed: [...model.dismissed.slice(-49), request], pending: pending.filter((e) => e.request !== request) }),
			GrabbedLink: ({ item }) => {
				const row = rows.find((i) => i.id === item)
				return row === undefined || props.linkable !== true || props.readOnly !== undefined || !dated(row)
					? $.model
					: $.evolve({ link: { from: item, x: 0, y: 0, dx: 0, dy: 0, target: null } })
			},
			DraggedLink: ({ dy }) => {
				const link = model.link ?? null
				if (link === null) return $.model
				const target = linkTargetAt(props, rows, link.from, dy, ROW, dated)
				return target === link.target && dy === link.dy ? $.model : $.evolve({ link: { ...link, dy, target } })
			},
			ReleasedLink: () => {
				const link = model.link ?? null
				if (link === null) return $.model
				return link.target === null ? $.evolve({ link: null }) : $.evolve({ link: null }).emit(TimelineEvents.RequestedDependency({ from: link.from, to: link.target }))
			},
			CancelledLink: () => (model.link == null ? $.model : $.evolve({ link: null })),
		})
	},
	view: (h, model) => {
		const props = h.props
		const theme = themeOf(h)
		const s = styles(theme)
		const locale = props.locale ?? localeRead(h)?.locale
		const rows = rowsOf(props)
		const keys = timelineDates(props)
		const first = dayOf(props.from)
		const last = Math.max(first, dayOf(props.to))
		const days = last - first + 1
		const dayWidth = model.width > 0 ? model.width / days : 0
		const x = (day: number) => (day - first) * dayWidth
		const fmt = (day: number) => formatDate(isoOf(day), locale)
		const today = props.today === undefined ? null : dayOf(props.today)
		const inRange = (day: number) => day >= first && day <= last
		const colorProperty = props.colorBy === undefined ? undefined : props.fields.find((p) => p.key === props.colorBy)
		const refused = refusals(model.pending, props.records, props.outcomes).filter((r) => !model.dismissed.includes(r.request))
		const spans = new Map(rows.map((item) => [item.id, spanOf(model, props, item)]))

		const blockers = (item: Item) =>
			(props.dependencies ?? []).flatMap((d) => {
				if (d.to !== item.id) return []
				const from = rows.find((i) => i.id === d.from)
				const a = spans.get(d.from)
				const b = spans.get(d.to)
				if (from === undefined || a == null || b == null) return []
				return [b.start <= a.end ? `${from.title}, which ends after this starts` : from.title]
			})

		// today and the milestones, as lines down each row's track
		const lines = [
			...(today !== null && inRange(today) ? [{ id: "today", left: x(today) + dayWidth / 2 - 1, today: true }] : []),
			...(props.milestones ?? []).filter((m) => inRange(dayOf(m.date))).map((m) => ({ id: m.id, left: x(dayOf(m.date)), today: false })),
		]
		const markers = (key: string) => lines.map((l) => h.view.key(`${key}:${l.id}`).style({ ...(l.today ? s.today : s.milestone), left: l.left }))

		const row = (item: Item) => {
			const span = spans.get(item.id) ?? null
			const locked = lockedReason(props, item)
			const shown = [shownEdit(model.pending, props.outcomes, item, keys.start)._tag, shownEdit(model.pending, props.outcomes, item, keys.end)._tag]
			const option = colorProperty === undefined ? undefined : optionOf(colorProperty, String(item.values[colorProperty.key] ?? ""))
			const tone = option?.tone === undefined ? theme.color.accent : theme.choice[option.tone]
			const name = item.prefix === undefined ? item.title : `${item.prefix} ${item.title}`
			const blocked = blockers(item)
			const dragging = model.drag?.item === item.id && model.drag.days !== 0

			const bar = () => {
				if (span === null) return null
				const left = Math.max(0, x(span.start))
				const right = Math.min(model.width, x(span.end + 1))
				const said = `${name}: ${fmt(span.start)} to ${fmt(span.end)}${blocked.length === 0 ? "" : `, blocked by ${blocked.join(" and ")}`}`
				const actions =
					locked === undefined
						? [
								{ name: "earlier", label: t(h, "timeline.earlier") },
								{ name: "later", label: t(h, "timeline.later") },
								{ name: "shorter", label: "End a day earlier" },
								{ name: "longer", label: "End a day later" },
							]
						: []
				// a tap opens the record; a drag moves the bar
				const tap = Pressable(h, { onPress: TimelineMessage.PressedBar({ item: item.id }), props: { ...pressFeedback(s.pressed) } })
				const pan = Pan(h, {
					element: tap,
					props: { axis: "x", threshold: 6 },
					...(locked === undefined
						? {
								onStart: TimelineMessage.Grabbed({ item: item.id }),
								onMove: (g: { readonly dx: number }) => TimelineMessage.Dragged({ dx: g.dx }),
								onEnd: TimelineMessage.Released(),
								onCancel: TimelineMessage.Cancelled(),
							}
						: {}),
				})
				return pan
					.style({
						...s.bar,
						left,
						width: Math.max(8, right - left),
						backgroundColor: alpha(tone, dragging ? 0.35 : 0.18),
						borderColor: alpha(tone, 0.5),
						...(locked !== undefined ? s.locked : {}),
						...(shown.includes("Pending") ? s.pending : {}),
						...(shown.includes("Refused") ? s.refused : {}),
						...(model.link?.target === item.id ? s.linkTarget : {}),
					})
					.prop("role", "button")
					.prop("accessibilityLabel", said)
					.prop("accessibilityHint", locked)
					.prop("accessibilityState", a11yState({ busy: shown.includes("Pending"), disabled: locked !== undefined }))
					.prop("accessibilityActions", actions)
					.prop("testID", `bar-${item.id}`)
					.children(dragging && h.text.style(s.barText).prop("numberOfLines", 1).children(t(h, "timeline.fmtToFmt", { fmt: fmt(span.start), fmt2: fmt(span.end) })))
					.on("accessibilityAction", ({ actionName }) => {
						switch (actionName) {
							case "earlier":
								return TimelineMessage.Nudged({ item: item.id, start: span.start - 1, end: span.end - 1 })
							case "later":
								return TimelineMessage.Nudged({ item: item.id, start: span.start + 1, end: span.end + 1 })
							case "shorter":
								return TimelineMessage.Nudged({ item: item.id, start: span.start, end: span.end - 1 })
							case "longer":
								return TimelineMessage.Nudged({ item: item.id, start: span.start, end: span.end + 1 })
							default:
								return undefined
						}
					})
			}

			// drags out a new dependency onto the row below or above that this one blocks
			const linkDot = () => {
				if (span === null || props.linkable !== true || props.readOnly !== undefined || model.width === 0) return null
				const left = Math.min(model.width - 12, x(span.end + 1) + 4)
				return Pan(h, {
					element: h.view.prop("hitSlop", { top: 12, bottom: 12, left: 12, right: 12 }),
					props: { threshold: 0, capture: true },
					onStart: TimelineMessage.GrabbedLink({ item: item.id }),
					onMove: (g: { readonly dy: number }) => TimelineMessage.DraggedLink({ dy: g.dy }),
					onEnd: TimelineMessage.ReleasedLink(),
					onCancel: TimelineMessage.CancelledLink(),
				})
					.key("link")
					.style({ ...s.linkDot, left, ...(model.link?.from === item.id ? s.linkDotOn : {}) })
					.prop("importantForAccessibility", "no")
					.prop("testID", `link-${item.id}`)
			}

			return h.view.key(item.id).style(s.row).children(
				h.view.style(s.title).children(
					option?.glyph !== undefined && h.view.prop("importantForAccessibility", "no-hide-descendants").children(GlyphView(h, option.glyph, 14)),
					item.prefix !== undefined && h.text.style(s.prefix).prop("importantForAccessibility", "no").children(item.prefix),
					h.text.style(s.titleText).prop("numberOfLines", 1).prop("importantForAccessibility", "no").children(item.title),
				),
				span === null
					? locked === undefined
						? Pressable(h, { onPress: TimelineMessage.PressedSchedule({ item: item.id }), props: { ...pressFeedback(s.pressed) } })
								.style(s.track)
								.prop("role", "button")
								.prop("accessibilityLabel", `${t(h, "timeline.nameNoDates", { name })}. ${t(h, "timeline.schedule")}`)
								.children(h.text.style(s.schedule).children(`${t(h, "timeline.noDates")} · ${t(h, "timeline.schedule")}`))
						: h.text.style(s.undated).prop("accessibilityLabel", t(h, "timeline.nameNoDates", { name })).children(t(h, "timeline.noDates"))
					: h.view.style(s.track).children(markers(item.id), bar(), linkDot()),
			)
		}

		const scales = [
			{ value: "day", label: "Days" },
			{ value: "week", label: "Weeks" },
			{ value: "month", label: "Months" },
		]
		const toolbar =
			props.controls !== false &&
			h.view.style(s.toolbar).prop("role", "toolbar").prop("accessibilityLabel", t(h, "timeline.labelDates", { label: props.label })).children(
				h.view.style(s.toolRow).children(
					h.text.style(s.range).children(`${fmt(first)} – ${formatDate(isoOf(last), locale, { year: "numeric" })}`),
					Button(h, { label: t(h, "timeline.earlier"), iconOnly: true, size: "sm", emphasis: "ghost", icon: PathIcon(h, PREV, { viewBox: 16, size: 16, color: theme.color.fg }), onPress: TimelineMessage.PressedShift({ by: -1 }) }),
					Button(h, { label: t(h, "timeline.today"), size: "sm", emphasis: "outline", ...(today === null ? { disabled: true } : { onPress: TimelineMessage.PressedToday() }) }),
					Button(h, { label: t(h, "timeline.later"), iconOnly: true, size: "sm", emphasis: "ghost", icon: PathIcon(h, NEXT, { viewBox: 16, size: 16, color: theme.color.fg }), onPress: TimelineMessage.PressedShift({ by: 1 }) }),
				),
				SegmentedControl(h, {
					label: t(h, "timeline.scale"),
					value: props.scale ?? "week",
					options: scales,
					size: "sm",
					fullWidth: true,
					onChange: (value) => TimelineMessage.PickedScale({ scale: value === "day" || value === "month" ? value : "week" }),
				}),
			)

		const carried = model.drag === null || model.drag.days === 0 ? undefined : props.records.find((i) => i.id === model.drag?.item)
		const carriedSpan = carried === undefined ? null : spanOf(model, props, carried)
		const edges =
			carriedSpan === null
				? []
				: [
						{ side: "start", day: carriedSpan.start, x: x(carriedSpan.start) },
						{ side: "end", day: carriedSpan.end, x: x(carriedSpan.end) + dayWidth },
					]
		const ticks = timelineTicks(props, locale)
		// as many tick labels as fit: about one per 56 points
		const every = dayWidth === 0 ? 1 : Math.max(1, Math.ceil(ticks.length / Math.max(1, Math.floor(model.width / 56))))
		const axis = h.view
			.style(s.axis)
			.prop("importantForAccessibility", "no-hide-descendants")
			.prop("testID", "timeline-axis")
			.on("layout", ({ layout }) => (layout.width === model.width ? undefined : TimelineMessage.Measured({ width: layout.width })))
			.children(
				dayWidth > 0 &&
					ticks
						.filter((_, i) => i % every === 0)
						.map((tick) => h.text.key(String(tick.day)).style({ ...s.tick, ...(tick.strong ? s.tickStrong : {}), left: x(tick.day) }).prop("numberOfLines", 1).children(tick.label)),
				// while a bar moves, the axis names the days it would start and end on
				dayWidth > 0 &&
					edges.map((edge) =>
						h.text
							.key(`edge-${edge.side}`)
							.style({ ...s.edgeDay, left: edge.x - EDGE_LABEL / 2 })
							.prop("testID", `edge-${edge.side}`)
							.prop("numberOfLines", 1)
							.children(fmt(edge.day)),
					),
			)

		return h.view.style(s.root).children(
			toolbar,
			refused.map((r) =>
				h.view.key(r.request).style(s.refusal).children(
					h.text.style(s.refusalText).prop("role", "alert").prop("accessibilityLiveRegion", "polite").children(r.message),
					Button(h, { label: t(h, "timeline.dismiss"), size: "sm", emphasis: "ghost", onPress: TimelineMessage.Dismissed({ request: r.request }) }),
				),
			),
			axis,
			VirtualList(h, {
				props: { keys: rows.map((i) => i.id), itemSize: ROW, initialCount: 16, overscan: 6 },
				view: (list) =>
					list
						.list(h.scroll.style(s.list).prop("accessibilityLabel", props.label))
						.children(list.items.map((index) => list.item({ element: row(rows[index]!), index }))),
			}),
		)
	},
})
