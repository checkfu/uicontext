import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { UiSchema } from "effect/ui"
import { Schema } from "effect"
import {
	byDay,
	CalendarEvents,
	CalendarProps,
	chipFields,
	dateProperty,
	localToday,
	lockedReason,
	MONTH,
	planReschedule,
	shiftMonth,
	shownDate,
	weeksOf,
} from "../Calendar.core.ts"
import type { Item } from "../domain/Record.ts"
import { Edit, formatValue, isEmpty, prunePending, recordName, refusals, shownEdit } from "../domain/RecordQuery.ts"
import { labels, localeRead } from "../locale/labels.ts"
import { calendarLabels } from "../locale/en/calendar.ts"
import { localeSource } from "../locale/key.ts"
import { makeRequestNonce } from "../RequestNonce.ts"
import { themeSource } from "../theme/key.ts"
import { Button } from "./Button.ts"
import { Icon } from "./Icon.ts"
import { alpha, themed, themeOf, pressFeedback, holdDelay } from "./Theme.ts"
import { a11yState } from "./AccessibilityState.ts"

export { CalendarEvents, CalendarProps } from "../Calendar.core.ts"

const { t } = labels(calendarLabels)

// The calendar on a phone: the same month, records and requests as the browser's, from the shared
// rules in ../Calendar.core.ts. A month grid marks each day's records with dots; tapping a day lists
// its records under the grid. A long press on a record (or Move, for screen readers) asks for a day:
// the next day tapped is where it goes. It lands at once, and a refusal puts it back with the reason.
//
//   Calendar(h, { props: { label: "Tasks", records, fields, month }, onEmit: { RequestedMonth: ({ month }) => ... } })

const CalendarMessage = UiSchema.TaggedEnum({
	PickedMonth: { month: Schema.String },
	PickedDay: { day: Schema.String },
	PressedRecord: { item: Schema.String },
	StartedMove: { item: Schema.String },
	CancelledMove: {},
	ClickedCreate: { day: Schema.String },
	ClickedDismissRefusal: { request: Schema.String },
})

const CalendarModel = Schema.Struct({
	nonce: Schema.String,
	seq: Schema.Number,
	pending: Schema.Array(Edit),
	dismissed: Schema.Array(Schema.String),
	/** the device's date, when the app doesn't pass `today` */
	today: Schema.String,
	/** the day whose records show under the grid */
	selected: Schema.NullOr(Schema.String),
	/** the record waiting for a day to move to */
	moving: Schema.NullOr(Schema.String),
	/** a sentence for screen readers about the last move */
	said: Schema.String,
})

const DOTS = 3

const styles = themed((t) => ({
	root: { gap: t.space.md },
	header: { flexDirection: "row", alignItems: "center", gap: t.space.xs, paddingHorizontal: t.space.lg },
	title: { ...t.type.section, color: t.color.fg, flex: 1 },
	arrow: { width: t.density.control, height: t.density.control, alignItems: "center", justifyContent: "center", borderRadius: t.corner.control },
	pressed: { backgroundColor: t.color.hover },
	weekdays: { flexDirection: "row", paddingHorizontal: t.space.sm },
	weekday: { ...t.type.meta, color: t.color.faint, flex: 1, textAlign: "center" },
	grid: { paddingHorizontal: t.space.sm },
	week: { flexDirection: "row" },
	day: { flex: 1, alignItems: "center", gap: 3, paddingVertical: t.space.xs, minHeight: 48, borderRadius: t.corner.control },
	daySelected: { backgroundColor: t.color.selected },
	dayTarget: { borderWidth: t.stroke.control, borderColor: alpha(t.color.accent, 0.5), borderStyle: "dashed" },
	number: { width: 30, height: 30, borderRadius: t.corner.pill, alignItems: "center", justifyContent: "center" },
	numberToday: { backgroundColor: t.color.accent },
	numberText: { ...t.type.control, fontSize: t.font.base, color: t.color.fg, fontVariant: ["tabular-nums"] },
	numberTextToday: { color: t.color.accentFg, fontWeight: t.weight.semibold },
	outside: { color: t.color.faint },
	dots: { flexDirection: "row", gap: 3, height: 5 },
	dot: { width: 5, height: 5, borderRadius: t.corner.pill, backgroundColor: t.color.muted },
	dotPending: { opacity: 0.4 },
	banner: {
		flexDirection: "row",
		alignItems: "center",
		gap: t.space.sm,
		marginHorizontal: t.space.lg,
		paddingStart: t.space.md,
		borderRadius: t.corner.control,
		backgroundColor: t.color.selected,
	},
	bannerText: { ...t.type.body, color: t.color.fg, flex: 1 },
	refusal: { flexDirection: "row", alignItems: "center", gap: t.space.sm, marginHorizontal: t.space.lg },
	refusalText: { ...t.type.meta, color: t.color.danger, flex: 1 },
	agenda: { paddingHorizontal: t.space.sm },
	agendaHead: { flexDirection: "row", alignItems: "center", gap: t.space.sm, minHeight: t.density.control, paddingHorizontal: t.space.md },
	agendaTitle: { ...t.type.control, fontSize: t.font.base, fontWeight: t.weight.semibold, color: t.color.fg, flex: 1 },
	// an event is a row of the list, as every list's rows are: no card, a fill when pressed
	record: {
		flexDirection: "row",
		alignItems: "center",
		gap: t.space.md,
		minHeight: t.density.listRow,
		paddingHorizontal: t.space.md,
		paddingVertical: t.space.xs,
		borderRadius: t.corner.control,
		borderCurve: "continuous",
	},
	recordPressed: { backgroundColor: t.color.selected },
	recordMoving: { backgroundColor: alpha(t.color.accent, 0.14) },
	recordPending: { opacity: 0.6 },
	recordRefused: { backgroundColor: alpha(t.color.danger, 0.08) },
	time: { ...t.type.meta, color: t.color.muted, fontVariant: ["tabular-nums"], minWidth: 44 },
	recordMain: { flex: 1, minWidth: 0, gap: t.space.xxs },
	recordTitle: { ...t.type.body, fontSize: t.font.base, fontWeight: t.weight.medium, color: t.color.fg },
	recordMeta: { ...t.type.meta, color: t.color.muted },
	empty: { ...t.type.body, color: t.color.faint, paddingVertical: t.space.md, paddingHorizontal: t.space.md },
	notice: { ...t.type.body, color: t.color.warning, paddingHorizontal: t.space.lg },
	spoken: { position: "absolute", width: 1, height: 1, opacity: 0 },
} as const))

export const Calendar = Native.component({
	name: "Calendar",
	props: CalendarProps,
	model: CalendarModel,
	message: CalendarMessage,
	events: CalendarEvents,
	reads: { locale: localeSource, theme: themeSource },
}).make({
	init: () => ({ nonce: makeRequestNonce(), seq: 0, pending: [], dismissed: [], today: localToday(), selected: null, moving: null, said: "" }),
	update: ($, message) => {
		const props = $.props
		const model = $.model
		const pending = prunePending(model.pending, props.records, props.outcomes, model.dismissed)
		return CalendarMessage.match(message, {
			PickedMonth: ({ month }) =>
				MONTH.test(month) && month !== props.month ? $.evolve({ selected: null }).emit(CalendarEvents.RequestedMonth({ month })) : $.model,
			PickedDay: ({ day }) => {
				if (model.moving === null) return $.evolve({ selected: day })
				const plan = planReschedule({ pending }, props, {
					item: model.moving,
					day,
					request: `${model.nonce}.${model.seq}`,
					locale: props.locale ?? $.reads.locale?.locale,
				})
				return plan === null
					? $.evolve({ moving: null })
					: $.evolve({ moving: null, selected: day, seq: model.seq + 1, pending: [...pending, plan.edit], said: plan.said }).emit(
							CalendarEvents.RequestedEdit(plan.edit),
						)
			},
			PressedRecord: ({ item }) => (model.moving === null ? $.emit(CalendarEvents.RequestedOpen({ item })) : $.evolve({ moving: null })),
			StartedMove: ({ item }) => {
				const record = props.records.find((i) => i.id === item)
				const date = dateProperty(props)
				return record === undefined || date === undefined || lockedReason(props, record, date) !== undefined ? $.model : $.evolve({ moving: item })
			},
			CancelledMove: () => $.evolve({ moving: null }),
			ClickedCreate: ({ day }) => {
				const date = dateProperty(props)
				return props.create === undefined || props.readOnly !== undefined || date === undefined
					? $.model
					: $.emit(CalendarEvents.RequestedCreate({ values: { [date.key]: day } }))
			},
			ClickedDismissRefusal: ({ request }) =>
				$.evolve({ dismissed: [...model.dismissed.slice(-49), request], pending: pending.filter((e) => e.request !== request) }),
		})
	},
	view: (h, model) => {
		const props = h.props
		const theme = themeOf(h)
		const s = styles(theme)
		const locale = props.locale ?? localeRead(h)?.locale
		const date = dateProperty(props)
		if (date === undefined) {
			return h.view.style(s.agenda).children(
				h.text.style(s.agendaTitle).children(t(h, "calendar.noDateField")),
				h.text.style(s.empty).children(t(h, "calendar.aCalendarPlacesRecords")),
			)
		}
		const pending = prunePending(model.pending, props.records, props.outcomes, model.dismissed)
		const state = { pending }
		const today = props.today ?? model.today
		const month = MONTH.test(props.month) ? props.month : today.slice(0, 7)
		const weekStart = Math.min(6, Math.max(0, Math.trunc(props.weekStart ?? 0)))
		const weeks = weeksOf(month, weekStart)
		const days = byDay(state, props, date.key)
		const marks = chipFields(props, date)
		const selected = model.selected ?? (today.startsWith(month) ? today : `${month}-01`)
		const moving = model.moving === null ? undefined : props.records.find((i) => i.id === model.moving)
		const canCreate = props.create !== undefined && props.readOnly === undefined
		const refused = refusals(model.pending, props.records, props.outcomes).filter((r) => !model.dismissed.includes(r.request))

		const [y = 1970, m = 1] = month.split("-").map(Number)
		const title = new Intl.DateTimeFormat(locale, { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, 1)))
		const weekday = new Intl.DateTimeFormat(locale, { weekday: "narrow", timeZone: "UTC" })
		const dayLabel = new Intl.DateTimeFormat(locale, { dateStyle: "full", timeZone: "UTC" })
		const agendaLabel = new Intl.DateTimeFormat(locale, { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" })
		const clock = new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit", timeZone: "UTC" })
		const timeOf = (item: Item) => {
			const v = shownDate(state, props, item, date.key)
			const time = typeof v === "string" ? /^\d{4}-\d{2}-\d{2}T(\d{2}):(\d{2})/u.exec(v) : null
			return time === null ? undefined : clock.format(Date.UTC(1970, 0, 1, Number(time[1]), Number(time[2])))
		}

		const arrow = (icon: "back" | "forward", label: string, to: string) =>
			Pressable(h, { onPress: CalendarMessage.PickedMonth({ month: to }), props: { ...pressFeedback(s.pressed), hitSlop: 4 } })
				.style(s.arrow)
				.prop("role", "button")
				.prop("accessibilityLabel", label)
				.prop("testID", icon === "back" ? "previous-month" : "next-month")
				.children(Icon(h, icon, { size: 18, color: theme.color.muted }))

		const dayView = (day: string) => {
			const records = days.get(day) ?? []
			const d = new Date(`${day}T00:00:00Z`)
			const outside = !day.startsWith(month)
			const isToday = day === today
			const on = day === selected && moving === undefined
			const count = records.length === 0 ? "" : `, ${records.length}`
			return Pressable(h, { onPress: CalendarMessage.PickedDay({ day }), props: { ...pressFeedback(s.pressed) } })
				.key(day)
				.style({ ...s.day, ...(on ? s.daySelected : {}), ...(moving !== undefined && !outside ? s.dayTarget : {}) })
				.prop("role", "button")
				.prop("accessibilityLabel", `${dayLabel.format(d)}${count}`)
				.prop("accessibilityState", a11yState({ selected: on }))
				.prop("testID", `day-${day}`)
				.children(
					h.view.style({ ...s.number, ...(isToday ? s.numberToday : {}) }).children(
						h.text
							.style({ ...s.numberText, ...(outside ? s.outside : {}), ...(isToday ? s.numberTextToday : {}) })
							.children(String(d.getUTCDate())),
					),
					h.view.style(s.dots).children(
						...records.slice(0, DOTS).map((item) =>
							h.view.key(item.id).style({ ...s.dot, ...(shownEdit(pending, props.outcomes, item, date.key)._tag === "Pending" ? s.dotPending : {}) }),
						),
					),
				)
		}

		const recordView = (item: Item) => {
			const locked = lockedReason(props, item, date)
			const shown = shownEdit(pending, props.outcomes, item, date.key)
			const time = timeOf(item)
			const meta = marks.flatMap((f) => (isEmpty(item.values[f.key]) ? [] : [formatValue(f, item.values[f.key], locale)])).join(" · ")
			const name = item.title === "" ? t(h, "calendar.unnamedRecord") : item.title
			return Pressable(h, {
				onPress: CalendarMessage.PressedRecord({ item: item.id }),
				...(locked === undefined ? { onLongPress: CalendarMessage.StartedMove({ item: item.id }) } : {}),
				props: { ...pressFeedback(s.recordPressed), delayLongPress: holdDelay },
			})
				.key(item.id)
				.style({
					...s.record,
					...(model.moving === item.id ? s.recordMoving : {}),
					...(shown._tag === "Pending" ? s.recordPending : {}),
					...(shown._tag === "Refused" ? s.recordRefused : {}),
				})
				.prop("role", "button")
				.prop("accessibilityLabel", [time, name, meta].filter((part) => part !== undefined && part !== "").join(", "))
				.prop("accessibilityHint", locked)
				.prop("accessibilityState", a11yState({ busy: shown._tag === "Pending" }))
				.prop("accessibilityActions", locked === undefined ? [{ name: "move", label: t(h, "calendar.move") }] : [])
				.on("accessibilityAction", ({ actionName }) => (actionName === "move" ? CalendarMessage.StartedMove({ item: item.id }) : undefined))
				.prop("testID", `record-${item.id}`)
				.children(
					time !== undefined && h.text.style(s.time).children(time),
					h.view.style(s.recordMain).children(
						h.text.style(s.recordTitle).prop("numberOfLines", 2).children(name),
						meta !== "" && h.text.style(s.recordMeta).prop("numberOfLines", 1).children(meta),
					),
				)
		}

		const agenda = days.get(selected) ?? []
		return h.view.style(s.root).prop("accessibilityLabel", props.label).children(
			h.text.style(s.spoken).prop("accessibilityLiveRegion", "polite").children(model.said),
			props.controls !== false &&
				h.view.style(s.header).children(
					h.text.style(s.title).prop("role", "heading").children(title),
					arrow("back", t(h, "calendar.previousMonth"), shiftMonth(month, -1)),
					Button(h, { label: t(h, "calendar.today"), size: "sm", emphasis: "ghost", onPress: CalendarMessage.PickedMonth({ month: today.slice(0, 7) }) }),
					arrow("forward", t(h, "calendar.nextMonth"), shiftMonth(month, 1)),
				),
			props.readOnly !== undefined && h.text.style(s.notice).children(props.readOnly),
			moving !== undefined &&
				h.view.style(s.banner).prop("accessibilityLiveRegion", "polite").children(
					h.text.style(s.bannerText).children(t(h, "calendar.pickADayFor", { name: recordName(moving) })),
					Button(h, { label: t(h, "calendar.cancel"), size: "sm", emphasis: "ghost", onPress: CalendarMessage.CancelledMove() }),
				),
			...refused.slice(-2).map((r) =>
				h.view.key(r.request).style(s.refusal).prop("accessibilityLiveRegion", "polite").children(
					h.text.style(s.refusalText).children(`${recordName(props.records.find((i) => i.id === r.item))}: ${r.message}`),
					Button(h, { label: t(h, "calendar.dismiss"), size: "sm", emphasis: "ghost", onPress: CalendarMessage.ClickedDismissRefusal({ request: r.request }) }),
				),
			),
			h.view.style(s.weekdays).prop("importantForAccessibility", "no-hide-descendants").children(
				...weeks[0]!.map((day) => h.text.key(day).style(s.weekday).children(weekday.format(new Date(`${day}T00:00:00Z`)))),
			),
			h.view.style(s.grid).children(...weeks.map((week) => h.view.key(week[0]!).style(s.week).children(...week.map(dayView)))),
			h.view.style(s.agenda).children(
				h.view.style(s.agendaHead).children(
					h.text.style(s.agendaTitle).prop("role", "heading").children(agendaLabel.format(new Date(`${selected}T00:00:00Z`))),
					canCreate && Button(h, { label: props.create!, size: "sm", emphasis: "outline", onPress: CalendarMessage.ClickedCreate({ day: selected }), testID: "create" }),
				),
				...agenda.map(recordView),
				agenda.length === 0 && h.text.style(s.empty).children(t(h, "calendar.nothingOnThisDay")),
			),
		)
	},
})
