import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { Command, Component, Renderer, UiSchema } from "effect/ui"
import { Effect, Option, Schema } from "effect"
import { addDays, epochDay, firstDayOfWeek, type IsoDate, type TimeZoneId, wallTime, zoneName } from "../dates/DateMath.ts"
import { labels, localeRead } from "../locale/labels.ts"
import { timeGridLabels } from "../locale/en/timeGrid.ts"
import { millis, type Occurrence } from "../schedule/Events.ts"
import { allDayBars, clockMinutes, instantAt, isTimed, layoutDay, segmentsOfDay } from "../schedule/Layout.ts"
import { daysOf, periodDays, periodTitle, type TimeGridView } from "../schedule/Period.ts"
import { a11yState } from "./AccessibilityState.ts"
import { Button } from "./Button.ts"
import { Icon } from "./Icon.ts"
import { SegmentedControl } from "./SegmentedControl.ts"
import { alpha, themed, themeOf, pressFeedback, lineOf } from "./Theme.ts"

export { daysOf, periodDays, periodTitle, TimeGridView } from "../schedule/Period.ts"

const { t } = labels(timeGridLabels)

// Time Grid on a phone: a day or a week of hours with their events, in the grid's zone, and a second
// zone's hours beside them when there is one. A tap on an event opens it; a tap on an empty hour asks
// for a new event there. Events that overlap sit side by side; all-day ones sit in a row above the
// hours. The browser's grid drags to move and resize; a phone opens the event to change it.
//
//   TimeGrid(h, { label: "Calendar", occurrences, date, view: "week", timeZone, now,
//     onOpen: (id) => Msg.OpenedEvent({ id }), onCreate: (start, end) => Msg.RequestedNew({ start, end }) })

export interface TimeGridOptions<M> {
	/** what the grid shows: "Team calendar" */
	readonly label: string
	/** the occurrences to draw (see `expandEvents`); the grid picks the ones on its days */
	readonly occurrences: ReadonlyArray<Occurrence>
	/** a day in the period shown */
	readonly date: IsoDate
	readonly view: TimeGridView
	/** the spans the view switch offers, such as ["day", "week"]; all four by default, and no switch for one */
	readonly views?: ReadonlyArray<TimeGridView> | undefined
	/** the zone times are drawn in */
	readonly timeZone: TimeZoneId
	/** a second zone, its hours beside the first */
	readonly secondZone?: TimeZoneId | undefined
	/** the app's current instant (ISO): today and the line across it */
	readonly now: string
	/** the first day of the week, 0 (Sunday) to 6; the locale's by default */
	readonly weekStart?: number | undefined
	/** minutes a tap makes; 30 by default */
	readonly defaultDuration?: number | undefined
	/** the occurrence whose details are open: it's marked */
	readonly selected?: string | null | undefined
	/** why nothing can be added here: "You can view this calendar, not edit it" */
	readonly readOnly?: string | undefined
	/** draw the title, Today, Previous, Next and the view switch; true by default */
	readonly controls?: boolean | undefined
	readonly locale?: string | undefined
	readonly hour12?: boolean | undefined
	/** the minute to scroll to as it opens; 7:00 by default */
	readonly scrollTo?: number | undefined
	/** open an occurrence's details */
	readonly onOpen?: ((occurrence: string) => M) | undefined
	/** a new event over these times (ISO instants), or these days when `allDay` */
	readonly onCreate?: ((start: string, end: string, allDay: boolean) => M) | undefined
	/** show another period: a day in it */
	readonly onDate?: ((date: IsoDate) => M) | undefined
	readonly onView?: ((view: TimeGridView) => M) | undefined
	readonly testID?: string | undefined
}

const HOUR = 48
const BAR = 22

const viewLabels: Record<TimeGridView, string> = { day: "Day", "3day": "3 days", workweek: "Work week", week: "Week" }

const styles = themed((t) => ({
	root: { flex: 1, minHeight: 0 },
	toolbar: { flexDirection: "row", alignItems: "center", gap: t.space.xs, paddingHorizontal: t.space.lg, paddingVertical: t.space.sm },
	title: { ...t.type.control, fontWeight: t.weight.semibold, color: t.color.fg, flex: 1, minWidth: 0 },
	switch: { paddingHorizontal: t.space.lg, paddingBottom: t.space.sm },
	head: { flexDirection: "row", borderBottomWidth: t.stroke.hairline, borderColor: t.color.line },
	zones: { justifyContent: "flex-end", alignItems: "flex-end", paddingEnd: t.space.xs, paddingBottom: t.space.xs, flexDirection: "row", gap: t.space.xs },
	zone: { fontSize: t.font.xxs, color: t.color.faint, textAlign: "right" },
	dayHead: { flex: 1, minWidth: 0, alignItems: "center", gap: t.space.xxs, paddingVertical: t.space.sm },
	weekday: { ...t.type.meta, fontSize: t.font.xs, color: t.color.muted },
	dayNumber: { width: 28, height: 28, borderRadius: t.corner.pill, alignItems: "center", justifyContent: "center" },
	dayNumberToday: { backgroundColor: t.color.accent },
	dayText: { ...t.type.control, fontWeight: t.weight.semibold, color: t.color.fg, fontVariant: ["tabular-nums"] },
	dayTextToday: { color: t.color.accentFg },
	allDay: { flexDirection: "row", borderBottomWidth: t.stroke.hairline, borderColor: t.color.line, paddingVertical: t.space.xxs },
	allDayLabel: { fontSize: t.font.xxs, color: t.color.faint, textAlign: "right", paddingEnd: t.space.xs, paddingTop: t.space.xs },
	bars: { flex: 1, position: "relative" },
	bar: { position: "absolute", height: BAR - 2, borderRadius: t.corner.tag, paddingHorizontal: t.space.xs, justifyContent: "center" },
	grid: { flexDirection: "row", height: HOUR * 24 },
	gutter: { flexDirection: "row" },
	hours: { height: HOUR * 24 },
	hour: { position: "absolute", end: t.space.xs, fontSize: t.font.xxs, color: t.color.faint, fontVariant: ["tabular-nums"] },
	second: { color: t.color.muted },
	column: { flex: 1, minWidth: 0, height: HOUR * 24, borderStartWidth: t.stroke.hairline, borderColor: t.color.line },
	line: { position: "absolute", start: 0, end: 0, height: t.stroke.hairline, backgroundColor: t.color.line },
	slot: { position: "absolute", start: 0, end: 0, height: HOUR },
	slotPressed: { backgroundColor: t.color.hover },
	event: { position: "absolute", borderRadius: t.corner.tag, borderStartWidth: 3, paddingHorizontal: t.space.xs, paddingVertical: t.space.xxs, overflow: "hidden" },
	eventPressed: { opacity: t.state.pressed },
	eventTitle: { fontSize: t.font.meta, lineHeight: lineOf(t, "title", t.font.meta), fontWeight: t.weight.semibold, color: t.color.fg },
	eventTime: { fontSize: t.font.xs, lineHeight: lineOf(t, "label", t.font.xs), color: t.color.muted, fontVariant: ["tabular-nums"] },
	now: { position: "absolute", start: -4, end: 0, height: 2, backgroundColor: t.color.danger, flexDirection: "row", alignItems: "center" },
	nowDot: { width: 8, height: 8, borderRadius: t.corner.pill, marginTop: -3, backgroundColor: t.color.danger },
} as const))

const Hours = Native.ref("TimeGrid.hours")

/** Scrolls the hours to `y`, as they open. */
const ScrollHours = Command.make("TimeGrid.scrollHours", { args: { y: Schema.Number } }, ({ y }) =>
	Effect.gen(function* () {
		const node = yield* Renderer.Refs.use((refs) => refs.lookup(Hours))
		const host = yield* Effect.serviceOption(Native.Host)
		if (Option.isSome(node) && Option.isSome(host)) host.value.scrollTo(node.value, 0, y, false)
		return Component.noop
	}))

const HoursScrollMessage = UiSchema.TaggedEnum({ LaidOutHours: {} })

/** The hours' scroll, opened at `y` once it has a size. */
const HoursScroll = Native.component({
	name: "TimeGridHours",
	props: Schema.Struct({ y: Schema.Number }),
	model: Schema.Struct({ scrolled: Schema.Boolean }),
	message: HoursScrollMessage,
	slots: ["hours"],
}).make({
	init: () => ({ scrolled: false }),
	update: {
		LaidOutHours: ($) => ($.model.scrolled ? $.model : $.evolve({ scrolled: true }).run(ScrollHours.make({ y: $.props.y }))),
	},
	view: (h) => h.scroll.ref(Hours).style({ flex: 1 }).on("layout", () => HoursScrollMessage.LaidOutHours()).children(h.slots.hours),
})

/** A day or a week of hours with their events: tap one to open it, or an empty hour to add one. */
export const TimeGrid = <M>(h: Native.H<M>, options: TimeGridOptions<M>) => {
	const theme = themeOf(h)
	const s = styles(theme)
	const locale = options.locale ?? localeRead(h)?.locale
	const zone = options.timeZone
	const weekStart = Math.min(6, Math.max(0, Math.trunc(options.weekStart ?? firstDayOfWeek(locale))))
	const days = daysOf(options.date, options.view, weekStart)
	const nowMs = millis(options.now)
	const today = wallTime(nowMs, zone).date
	const second = options.secondZone !== undefined && options.secondZone !== zone ? options.secondZone : undefined
	const gutter = second === undefined ? 44 : 84
	const hour12 = options.hour12 === undefined ? {} : { hour12: options.hour12 }
	const hourIn = (z: TimeZoneId) => new Intl.DateTimeFormat(locale, { hour: "numeric", timeZone: z, ...hour12 })
	const timeIn = new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit", timeZone: zone, ...hour12 })
	const dayName = new Intl.DateTimeFormat(locale, { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" })
	const weekday = new Intl.DateTimeFormat(locale, { weekday: days.length > 1 ? "narrow" : "short", timeZone: "UTC" })
	const views = (["day", "3day", "workweek", "week"] as const).filter((v) => options.views === undefined || options.views.includes(v))
	const length = Math.max(15, options.defaultDuration ?? 30)
	const canCreate = options.onCreate !== undefined && options.readOnly === undefined
	const titleOf = (o: Occurrence) => (o.title === "" ? t(h, "timeGrid.untitledEvent") : o.title)
	const tone = (o: Occurrence) => theme.choice[o.color ?? "blue"]
	const first = days[0]!

	const toolbar = options.controls !== false && [
		h.view.key("toolbar").style(s.toolbar).children(
			// the day heads its own column, so a day is titled by its month
			h.text.style(s.title).prop("role", "heading").prop("numberOfLines", 1).children(periodTitle(days.length === 1 ? [first, first] : days, locale)),
			options.onDate !== undefined && Button(h, { label: t(h, "timeGrid.today2"), size: "sm", emphasis: "ghost", onPress: options.onDate(today) }).key("today"),
			options.onDate !== undefined && Button(h, { label: t(h, "timeGrid.previous"), size: "sm", emphasis: "ghost", iconOnly: true, icon: Icon(h, "back", { size: 16, color: theme.color.fg }), onPress: options.onDate(addDays(options.date, -periodDays(options.view))) }).key("previous"),
			options.onDate !== undefined && Button(h, { label: t(h, "timeGrid.next"), size: "sm", emphasis: "ghost", iconOnly: true, icon: Icon(h, "forward", { size: 16, color: theme.color.fg }), onPress: options.onDate(addDays(options.date, periodDays(options.view))) }).key("next"),
		),
		views.length > 1 && options.onView !== undefined && h.view.key("switch").style(s.switch).children(SegmentedControl(h, {
			label: t(h, "timeGrid.view"), value: options.view, fullWidth: true,
			options: views.map((v) => ({ value: v, label: viewLabels[v] })),
			onChange: (v) => options.onView!(v as TimeGridView),
		})),
	]

	const head = h.view.key("head").style(s.head).children(
		h.view.style({ ...s.zones, width: gutter }).prop("importantForAccessibility", "no-hide-descendants").children(
			second !== undefined && h.text.style(s.zone).children(zoneName(second, nowMs, locale, "short")),
			second !== undefined && h.text.style(s.zone).children(zoneName(zone, nowMs, locale, "short")),
		),
		...days.map((day) => {
			const isToday = day === today
			const d = epochDay(day) * 86_400_000
			return h.view.key(day).style(s.dayHead).prop("accessible", true).prop("role", "heading").prop("accessibilityLabel", `${dayName.format(d)}${isToday ? `, ${t(h, "timeGrid.today")}` : ""}`).children(
				h.text.style(s.weekday).children(weekday.format(d)),
				h.view.style({ ...s.dayNumber, ...(isToday ? s.dayNumberToday : {}) }).children(
					h.text.style({ ...s.dayText, ...(isToday ? s.dayTextToday : {}) }).children(String(Number(day.slice(8, 10)))),
				),
			)
		}),
	)

	const bars = allDayBars(options.occurrences, days, zone)
	const lanes = bars.reduce((n, b) => Math.max(n, b.lane + 1), 0)
	const allDay = lanes > 0 && h.view.key("all-day").style(s.allDay).children(
		h.text.style({ ...s.allDayLabel, width: gutter }).prop("importantForAccessibility", "no").children(t(h, "timeGrid.allDay")),
		h.view.style({ ...s.bars, height: lanes * BAR }).children(
			...bars.map((bar) =>
				Pressable(h, options.onOpen === undefined ? {} : { onPress: options.onOpen(bar.occurrence.id), props: { ...pressFeedback(s.eventPressed) } })
					.key(`bar:${bar.occurrence.id}`)
					.style({
						...s.bar,
						top: bar.lane * BAR,
						start: `${(bar.from / days.length) * 100}%`,
						width: `${((bar.to - bar.from + 1) / days.length) * 100}%`,
						backgroundColor: alpha(tone(bar.occurrence), options.selected === bar.occurrence.id ? 0.32 : 0.18),
					})
					.prop("role", "button")
					.prop("accessibilityLabel", `${titleOf(bar.occurrence)}, ${t(h, "timeGrid.allDay")}`)
					.children(h.text.style(s.eventTitle).prop("numberOfLines", 1).children(titleOf(bar.occurrence))),
			),
		),
	)

	const hours = Array.from({ length: 24 }, (_, i) => i)
	const label = (z: TimeZoneId, hour: number) => hourIn(z).format(millis(instantAt(first, hour * 60, zone)))
	const gutterView = h.view.style({ ...s.gutter, width: gutter }).prop("importantForAccessibility", "no-hide-descendants").children(
		second !== undefined && h.view.style({ ...s.hours, flex: 1 }).children(
			...hours.slice(1).map((hour) => h.text.key(`b${hour}`).style({ ...s.hour, ...s.second, top: hour * HOUR - 7 }).children(label(second, hour))),
		),
		h.view.style({ ...s.hours, flex: 1 }).children(
			...hours.slice(1).map((hour) => h.text.key(`a${hour}`).style({ ...s.hour, top: hour * HOUR - 7 }).children(label(zone, hour))),
		),
	)

	const timed = options.occurrences.filter((o) => isTimed(o, zone))
	const column = (day: IsoDate) => {
		const placed = layoutDay(segmentsOfDay(timed, day, zone))
		const name = dayName.format(epochDay(day) * 86_400_000)
		const nowAt = day === today ? clockMinutes(nowMs, zone) : null
		return h.view.key(day).style(s.column).children(
			...hours.slice(1).map((hour) => h.view.key(`l${hour}`).style({ ...s.line, top: hour * HOUR }).prop("importantForAccessibility", "no")),
			...(canCreate
				? hours.map((hour) => {
					const start = instantAt(day, hour * 60, zone)
					return Pressable(h, { onPress: options.onCreate!(start, instantAt(day, hour * 60 + length, zone), false), props: { ...pressFeedback(s.slotPressed) } })
						.key(`s${hour}`)
						.style({ ...s.slot, top: hour * HOUR })
						.prop("role", "button")
						.prop("accessibilityLabel", `${t(h, "timeGrid.newEvent")}, ${name}, ${timeIn.format(millis(start))}`)
				})
				: []),
			...placed.map((p) => {
				const o = p.occurrence
				const top = (p.top / 60) * HOUR
				const height = Math.max(18, ((p.bottom - p.top) / 60) * HOUR - 2)
				const time = `${timeIn.format(millis(o.start))} – ${timeIn.format(Math.max(millis(o.start), millis(o.end)))}`
				const selected = options.selected === o.id
				return Pressable(h, options.onOpen === undefined ? {} : { onPress: options.onOpen(o.id), props: { ...pressFeedback(s.eventPressed) } })
					.key(`e:${o.id}`)
					.style({
						...s.event,
						top: top + 1,
						height,
						start: `${(p.column / p.columns) * 100}%`,
						width: `${(p.span / p.columns) * 100}%`,
						borderColor: tone(o),
						backgroundColor: alpha(tone(o), selected ? 0.32 : 0.18),
						...(o.response === "declined" ? { opacity: 0.6 } : {}),
					})
					.prop("role", "button")
					.prop("accessibilityLabel", [titleOf(o), time, name, o.location].filter((x) => x !== undefined && x !== "").join(", "))
					.prop("accessibilityState", a11yState({ selected }))
					.prop("testID", `grid-event-${o.id}`)
					.children(
						h.text.style({ ...s.eventTitle, ...(o.response === "declined" ? { textDecorationLine: "line-through" } : {}) }).prop("numberOfLines", height < 34 ? 1 : 2).children(titleOf(o)),
						height >= 34 && days.length < 7 && h.text.style(s.eventTime).prop("numberOfLines", 1).children(time),
					)
			}),
			nowAt !== null && h.view.key("now").style({ ...s.now, top: (nowAt / 60) * HOUR - 1 }).prop("importantForAccessibility", "no").children(h.view.style(s.nowDot)),
		)
	}

	return h.view.style(s.root).prop("accessibilityLabel", options.label).prop("testID", options.testID).children(
		...(toolbar === false ? [] : toolbar),
		head,
		allDay,
		HoursScroll(h, {
			key: options.view,
			// a little above the hour, so its label shows
			props: { y: Math.max(0, ((options.scrollTo ?? 7 * 60) / 60) * HOUR - 12) },
			slots: { hours: h.view.style(s.grid).children(gutterView, ...days.map(column)) },
		}),
	)
}
