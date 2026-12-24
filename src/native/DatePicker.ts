import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { UiSchema } from "effect/ui"
import { Schema } from "effect"
import { DatePickerEvents, DatePickerProps, openingMonth, rulesOf, typedValue } from "../DatePicker.core.ts"
import { DatePeriod, halfOf, periodEnd, quarterOf } from "../dates/Periods.ts"
import {
	addDays,
	addMonths,
	boundsOf,
	dateProblem,
	dayParts,
	firstDayOfWeek,
	firstOfMonth,
	formatDate,
	IsoDate,
	isoOf,
	monthNames,
	parseDate,
	startOfMonth,
	startOfWeek,
	weeksOf,
} from "../dates/DateMath.ts"
import { localeSource } from "../locale/key.ts"
import { labels, localeRead } from "../locale/labels.ts"
import { datePickerLabels } from "../locale/en/datePicker.ts"
import { segmentFieldLabels } from "../locale/en/segmentField.ts"
import { a11yState } from "./AccessibilityState.ts"
import { Button } from "./Button.ts"
import { Icon } from "./Icon.ts"
import { Sheet } from "./Sheet.ts"
import { themed, themeOf, themeSource, pressFeedback } from "./Theme.ts"

const { t } = labels({ ...datePickerLabels, ...segmentFieldLabels })

// DatePicker on a phone: a field that shows the day, and a sheet with a month of days to pick from.
// The sheet also takes typed words ("tomorrow", "next fri", "in 2 weeks"), steps by month, and has
// Today. Days outside `min` and `max`, and unavailable ones, can't be picked. The caller owns the
// value (an ISO day or null) and today, which the picker never reads from the clock.
//
// With `periods`, the sheet also picks months, quarters, halves or years, and takes "Q4" or
// "May 2027"; the value is the span's last day and the change says which span. `presets` adds quick
// picks such as "End of this week".
//
// Opened from another control (`openedFrom`, such as a record's date field), it draws only the sheet,
// open at once, and asks to close after a pick or a dismissal. With `look: "trigger"`, the caller's
// own view in the `trigger` slot (a chip, a property row) opens the sheet when pressed.
//
//   DatePicker(h, {
//     props: { label: "Due date", value: model.due, today: model.today },
//     onEmit: { RequestedChange: ({ value }) => Msg.PickedDue({ value }) },
//   })

const DatePickerMessage = UiSchema.TaggedEnum({
	Opened: {},
	Closed: {},
	MovedMonth: { by: Schema.Number },
	PickedDay: { day: IsoDate },
	PickedToday: {},
	Cleared: {},
	Typed: { text: Schema.String },
	Submitted: {},
	PickedView: { period: DatePeriod },
	PickedSpan: { value: IsoDate, period: DatePeriod },
	PickedPreset: { words: Schema.String },
})

/** How far the span views step, in months. */
const spanStep = { day: 1, month: 12, quarter: 36, half: 36, year: 144 } as const

const DAY = 44

type Message = typeof DatePickerMessage.Type

/** The props with the app's locale filled in where the caller left it out. */
const localized = <P extends { readonly locale?: string | undefined }>(from: object, props: P): P => {
	const locale = props.locale ?? localeRead(from)?.locale
	return locale === undefined ? props : { ...props, locale }
}

const styles = themed((t) => ({
	root: { gap: t.space.xs },
	label: { ...t.type.control, color: t.color.fg },
	mark: { color: t.color.danger },
	field: {
		flexDirection: "row",
		alignItems: "center",
		gap: t.space.md,
		minHeight: t.density.control,
		paddingStart: t.space.lg,
		paddingEnd: t.space.xs,
		borderWidth: t.stroke.control,
		borderColor: t.color.controlLine,
		borderRadius: t.corner.control,
		backgroundColor: t.color.panel,
	},
	quiet: { backgroundColor: t.color.raised, borderColor: t.color.lineStrong },
	invalid: { borderColor: t.color.danger },
	pressed: { backgroundColor: t.color.hover },
	disabled: { opacity: t.state.disabled },
	value: { ...t.type.body, fontSize: t.font.lg, color: t.color.fg, flex: 1 },
	empty: { color: t.color.faint },
	clear: { width: t.density.control, height: t.density.control, alignItems: "center", justifyContent: "center" },
	description: { ...t.type.meta, fontWeight: t.weight.regular, color: t.color.muted },
	error: { ...t.type.meta, color: t.color.danger },
	typed: {
		...t.type.body,
		fontSize: t.font.lg,
		lineHeight: undefined,
		color: t.color.fg,
		minHeight: t.density.control,
		paddingHorizontal: t.space.lg,
		borderWidth: t.stroke.control,
		borderColor: t.color.controlLine,
		borderRadius: t.corner.control,
		backgroundColor: t.color.panel,
	},
	typedHint: { ...t.type.meta, fontWeight: t.weight.regular, color: t.color.muted, minHeight: t.type.meta.lineHeight, marginTop: t.space.xs },
	typedWrong: { color: t.color.danger },
	head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: t.space.lg },
	month: { ...t.type.cardTitle, color: t.color.fg },
	step: { width: t.density.control, height: t.density.control, alignItems: "center", justifyContent: "center", borderRadius: t.corner.control },
	off: { opacity: 0.3 },
	week: { flexDirection: "row", justifyContent: "space-between" },
	weekday: { ...t.type.meta, width: DAY, textAlign: "center", color: t.color.muted, paddingVertical: t.space.xs },
	day: { width: DAY, height: DAY, alignItems: "center", justifyContent: "center", borderRadius: t.corner.pill },
	blank: { width: DAY, height: DAY },
	weekend: { backgroundColor: t.color.hover },
	today: { borderWidth: t.stroke.control, borderColor: t.color.lineStrong },
	picked: { backgroundColor: t.color.accent },
	dayText: { ...t.type.body, fontSize: t.font.lg, color: t.color.fg, fontVariant: ["tabular-nums"] },
	dayPicked: { color: t.color.accentFg, fontWeight: t.weight.semibold },
	dayOff: { color: t.color.faint, textDecorationLine: "line-through" },
	row: { flexDirection: "row", flexWrap: "wrap", gap: t.space.xs },
	views: { flexDirection: "row", padding: t.space.xxs, gap: t.space.xxs, borderRadius: t.corner.control, backgroundColor: t.color.hover },
	view: { flex: 1, minHeight: t.density.control, alignItems: "center", justifyContent: "center", borderRadius: t.corner.control },
	viewOn: { backgroundColor: t.color.raised },
	viewText: { ...t.type.meta, color: t.color.muted },
	viewTextOn: { color: t.color.fg },
	preset: { minHeight: t.density.control, paddingHorizontal: t.space.md, justifyContent: "center", borderRadius: t.corner.control, borderWidth: t.stroke.control, borderColor: t.color.line },
	presetText: { ...t.type.control, color: t.color.fg },
	spanRow: { flexDirection: "row", alignItems: "center", gap: t.space.xs },
	spanYear: { ...t.type.meta, width: 48, color: t.color.muted },
	pill: { flex: 1, minWidth: 64, height: DAY, alignItems: "center", justifyContent: "center", borderRadius: t.corner.control },
} as const))

const viewKey = { day: "datePicker.day", month: "datePicker.month", quarter: "datePicker.quarter", half: "datePicker.half", year: "datePicker.year" } as const


export const DatePicker = Native.component({
	name: "DatePicker",
	props: DatePickerProps,
	model: Schema.Struct({ open: Schema.Boolean, month: Schema.NullOr(IsoDate), text: Schema.String, view: Schema.NullOr(DatePeriod), shut: Schema.optional(Schema.Boolean) }),
	message: DatePickerMessage,
	events: DatePickerEvents,
	reads: { theme: themeSource, locale: localeSource },
	slots: ["trigger"],
}).make({
	init: () => ({ open: false, month: null, text: "", view: null }),
	update: ($, message: Message) => {
		const props = localized($, $.props)
		const locked = props.disabled === true || props.readOnly === true
		const spans = (props.periods ?? []).length > 0
		// opened from another control, a shut sheet asks that control to take over again
		const borrowed = props.openedFrom !== undefined
		const pick = (value: IsoDate | null, period: DatePeriod = "day") => {
			const closed = $.set({ open: false, month: null, text: "", view: null, ...(borrowed ? { shut: true } : {}) })
			const changed = value === props.value && (!spans || period === (props.period ?? "day")) ? closed : closed.emit(DatePickerEvents.RequestedChange(spans ? { value, period } : { value }))
			return borrowed ? changed.emit(DatePickerEvents.RequestedClose()) : changed
		}
		const shown = $.model.month ?? openingMonth(props)
		const parse = (text: string) => parseDate(text, { locale: props.locale, today: props.today, firstDay: props.firstDayOfWeek })
		switch (message._tag) {
			case "Opened":
				return props.disabled === true ? $.model : $.set({ open: true, month: openingMonth(props), text: "", view: null })
			case "Closed":
				return borrowed ? $.set({ ...$.model, open: false, shut: true }).emit(DatePickerEvents.RequestedClose()) : $.set({ ...$.model, open: false })
			case "MovedMonth":
				return $.set({ ...$.model, month: addMonths(shown, message.by * spanStep[$.model.view ?? props.period ?? "day"]) })
			case "PickedDay":
				return locked || dateProblem(message.day, rulesOf(props), props.locale) !== null ? $.model : pick(message.day)
			case "PickedToday":
				return locked || dateProblem(props.today, rulesOf(props), props.locale) !== null ? $.model : pick(props.today)
			case "Cleared":
				return locked ? $.model : pick(null)
			case "Typed": {
				const typed = typedValue(message.text, props)
				// the month (or span) follows what's typed, so it shows before it's picked
				return $.set({ ...$.model, text: message.text, month: typed === null ? $.model.month : startOfMonth(typed.value), view: typed === null || !spans ? $.model.view : typed.period })
			}
			case "Submitted": {
				const typed = typedValue($.model.text, props)
				return locked || typed === null || dateProblem(typed.value, rulesOf(props), props.locale) !== null ? $.model : pick(typed.value, typed.period)
			}
			case "PickedView":
				return $.set({ ...$.model, view: message.period })
			case "PickedSpan":
				return locked ? $.model : pick(message.value, message.period)
			case "PickedPreset": {
				const day = parse(message.words)
				return locked || day === null || dateProblem(day, rulesOf(props), props.locale) !== null ? $.model : pick(day)
			}
		}
	},
	view: (h, model) => {
		const props = localized(h, h.props)
		const theme = themeOf(h)
		const s = styles(theme)
		const locked = props.disabled === true || props.readOnly === true
		const month = model.month ?? openingMonth(props)
		const { min, max } = boundsOf(rulesOf(props))
		const first = props.firstDayOfWeek ?? firstDayOfWeek(props.locale)
		const periods = props.periods ?? []
		const valuePeriod = props.period ?? "day"
		const wanted = (model.open || (h.props.openedFrom !== undefined && model.shut !== true) ? model.view : null) ?? valuePeriod
		const shownPeriod = periods.length === 0 || periods.includes(wanted) ? wanted : periods[0]!
		const spanName = (value: IsoDate, period: DatePeriod) => {
			const { year } = dayParts(value)
			switch (period) {
				case "day":
					return formatDate(value, props.locale, { dateStyle: "medium" })
				case "month":
					return formatDate(value, props.locale, { month: "long", year: "numeric" })
				case "quarter":
					return t(h, "datePicker.quarterOf", { n: String(quarterOf(value)), year: String(year) })
				case "half":
					return t(h, "datePicker.halfOf", { n: String(halfOf(value)), year: String(year) })
				case "year":
					return String(year)
			}
		}
		const shown = props.value === null ? null : spanName(props.value, valuePeriod)
		const problem = props.error ?? null
		const hint = [props.description, problem ?? undefined].filter((line) => line !== undefined && line !== "").join(". ")
		const typedAs = model.text.trim() === "" ? null : typedValue(model.text, props)
		const typed = typedAs?.value ?? null
		const typedProblem = typed === null ? null : dateProblem(typed, rulesOf(props), props.locale)
		const canPrev = min === null || addDays(month, -1) >= min
		const canNext = max === null || addMonths(month, 1) <= max
		const long = (day: IsoDate) => formatDate(day, props.locale, { weekday: "long", year: "numeric", month: "long", day: "numeric" })

		const day = (d: IsoDate | null, index: number) => {
			if (d === null) return h.view.key(`blank-${index}`).style(s.blank)
			const picked = d === props.value
			const off = dateProblem(d, rulesOf(props), props.locale) !== null
			const today = d === props.today
			return Pressable(h, off || locked ? {} : { onPress: DatePickerMessage.PickedDay({ day: d }), props: { ...pressFeedback(s.pressed) } })
				.key(d)
				.style({ ...s.day, ...(props.weekends === true && [0, 6].includes(new Date(`${d}T00:00:00Z`).getUTCDay()) ? s.weekend : {}), ...(today ? s.today : {}), ...(picked ? s.picked : {}) })
				.prop("role", "button")
				.prop("accessibilityLabel", today ? `${t(h, "datePicker.today")}, ${long(d)}` : long(d))
				.prop("accessibilityState", off ? { selected: picked, disabled: true } : { selected: picked })
				.children(h.text.style({ ...s.dayText, ...(picked ? s.dayPicked : off ? s.dayOff : {}) }).children(String(dayParts(d).day)))
		}
		// months, quarters, halves and years: rows of pills
		const pill = (period: DatePeriod, start: IsoDate, end: IsoDate, name: string) => {
			const picked = (props.value !== null && valuePeriod === period && periodEnd(props.value, period) === end) || (typedAs?.period === period && typedAs.value === end)
			const off = (min !== null && end < min) || (max !== null && start > max)
			const current = props.today >= start && props.today <= end
			return Pressable(h, off || locked ? {} : { onPress: DatePickerMessage.PickedSpan({ value: end, period }), props: { ...pressFeedback(s.pressed) } })
				.key(end)
				.style({ ...s.pill, ...(current ? s.today : {}), ...(picked ? s.picked : {}) })
				.prop("role", "button")
				.prop("accessibilityLabel", spanName(end, period))
				.prop("accessibilityState", off ? { selected: picked, disabled: true } : { selected: picked })
				.children(h.text.style({ ...s.dayText, ...(picked ? s.dayPicked : off ? s.dayOff : {}) }).children(name))
		}
		const year = dayParts(month).year
		const monthEnd = (y: number, m: number) => periodEnd(firstOfMonth(y, m), "month")
		const spanRows = (period: Exclude<DatePeriod, "day">) => {
			switch (period) {
				case "month": {
					const names = monthNames(props.locale, "short")
					return [0, 4, 8].map((at) => h.view.key(`m-${at}`).style(s.spanRow).children(names.slice(at, at + 4).map((name, i) => pill("month", firstOfMonth(year, at + i + 1), monthEnd(year, at + i + 1), name))))
				}
				case "quarter":
				case "half": {
					const count = period === "quarter" ? 4 : 2
					const size = 12 / count
					return [year, year + 1, year + 2].map((y) =>
						h.view.key(`y-${y}`).style(s.spanRow).children(
							h.text.style(s.spanYear).children(String(y)),
							...Array.from({ length: count }, (_, i) => pill(period, firstOfMonth(y, i * size + 1), monthEnd(y, (i + 1) * size), `${period === "quarter" ? "Q" : "H"}${i + 1}`)),
						),
					)
				}
				case "year":
					return [0, 4, 8].map((at) => h.view.key(`yr-${at}`).style(s.spanRow).children(Array.from({ length: 4 }, (_, i) => year - 4 + at + i).map((y) => pill("year", firstOfMonth(y, 1), isoOf(y, 12, 31)!, String(y)))))
			}
		}
		const spanTitle = (period: Exclude<DatePeriod, "day">) => (period === "month" ? String(year) : period === "year" ? `${year - 4}–${year + 7}` : `${year}–${year + 2}`)
		const step = (by: number, can: boolean) =>
			Pressable(h, can ? { onPress: DatePickerMessage.MovedMonth({ by }), props: { ...pressFeedback(s.pressed) } } : {})
				.style({ ...s.step, ...(can ? {} : s.off) })
				.prop("role", "button")
				.prop("accessibilityLabel", shownPeriod === "day" ? t(h, by < 0 ? "datePicker.previousMonth" : "datePicker.nextMonth") : t(h, by < 0 ? "datePicker.earlier" : "datePicker.later"))
				.prop("accessibilityState", can ? {} : { disabled: true })
				.children(Icon(h, by < 0 ? "back" : "forward", 20))

		const borrowed = props.openedFrom !== undefined
		const sheet = Sheet(h, {
			open: borrowed ? model.shut !== true : model.open,
			title: props.label,
			onOpenChange: (open) => (open ? DatePickerMessage.Opened() : DatePickerMessage.Closed()),
			children: [
				(props.presets ?? []).length > 0 &&
					props.readOnly !== true &&
					h.view.style(s.row).children(
						props.presets!.map((preset) =>
							Pressable(h, { onPress: DatePickerMessage.PickedPreset({ words: preset.words }), props: { ...pressFeedback(s.pressed) } })
								.key(preset.words)
								.style(s.preset)
								.prop("role", "button")
								.prop("accessibilityLabel", preset.label)
								.children(h.text.style(s.presetText).children(preset.label)),
						),
					),
				periods.length > 1 &&
					h.view.style(s.views).prop("accessibilityLabel", t(h, "datePicker.pickBy")).children(
						periods.map((period) =>
							Pressable(h, { onPress: DatePickerMessage.PickedView({ period }) })
								.key(period)
								.style({ ...s.view, ...(period === shownPeriod ? s.viewOn : {}) })
								.prop("role", "tab")
								.prop("accessibilityLabel", t(h, viewKey[period]))
								.prop("accessibilityState", a11yState({ selected: period === shownPeriod }))
								.children(h.text.style({ ...s.viewText, ...(period === shownPeriod ? s.viewTextOn : {}) }).children(t(h, viewKey[period]))),
						),
					),
				props.typing !== false &&
					props.readOnly !== true &&
					h.view.children(
						h.input
							.style(s.typed)
							.value(model.text)
							.placeholder(t(h, periods.length > 0 ? "datePicker.typeASpanLike" : "datePicker.typeADateLike"))
							.prop("placeholderTextColor", theme.color.faint)
							.prop("selectionColor", theme.color.accent)
							.prop("autoCorrect", false)
							.prop("autoCapitalize", "none")
							.prop("returnKeyType", "done")
							.prop("accessibilityLabel", t(h, "datePicker.typeADate"))
							.on("input", ({ value }) => DatePickerMessage.Typed({ text: value }))
							.on("submit", DatePickerMessage.Submitted()),
						h.text
							.style({ ...s.typedHint, ...(model.text.trim() !== "" && (typed === null || typedProblem !== null) ? s.typedWrong : {}) })
							.prop("accessibilityLiveRegion", "polite")
							.children(
								model.text.trim() === ""
									? ""
									: typedAs === null
										? t(h, periods.length > 0 ? "datePicker.notASpanYet" : "datePicker.notADateYet")
										: (typedProblem ?? (typedAs.period === "day" ? long(typedAs.value) : spanName(typedAs.value, typedAs.period))),
							),
					),
				h.view.style(s.head).children(
					step(-1, shownPeriod === "day" ? canPrev : true),
					h.text.style(s.month).prop("role", "heading").children(shownPeriod === "day" ? formatDate(month, props.locale, { month: "long", year: "numeric" }) : spanTitle(shownPeriod)),
					step(1, shownPeriod === "day" ? canNext : true),
				),
				...(shownPeriod !== "day" ? spanRows(shownPeriod) : []),
				shownPeriod === "day" && h.view.style(s.week).prop("importantForAccessibility", "no-hide-descendants").prop("accessibilityElementsHidden", true).children(
					Array.from({ length: 7 }, (_, i) => {
						const d = addDays(startOfWeek(month, first), i)
						return h.text.key(`wd-${i}`).style(s.weekday).children(formatDate(d, props.locale, { weekday: "narrow" }))
					}),
				),
				...(shownPeriod === "day" ? weeksOf(month, first).map((week, w) => h.view.key(`week-${w}`).style(s.week).children(week.map(day))) : []),
			],
			footer: [
				// with no field of its own, the sheet clears the value itself
				(borrowed || props.look === "trigger") && props.value !== null && props.clearable !== false && !locked && Button(h, { label: t(h, "datePicker.clear"), emphasis: "ghost", onPress: DatePickerMessage.Cleared() }),
				dateProblem(props.today, rulesOf(props), props.locale) === null && props.readOnly !== true && Button(h, { label: t(h, "datePicker.today"), onPress: DatePickerMessage.PickedToday() }),
				Button(h, { label: t(h, "datePicker.done"), tone: "accent", onPress: DatePickerMessage.Closed() }),
			],
		})

		// the caller's own control opens the sheet: it draws the look, the picker takes the press
		if (!borrowed && props.look === "trigger") {
			return h.view.children(
				Pressable(h, props.disabled === true ? {} : { onPress: DatePickerMessage.Opened(), props: { ...pressFeedback(s.pressed) } })
					.prop("role", "button")
					.prop("accessibilityLabel", `${props.label}, ${shown ?? t(h, "datePicker.noDate")}`)
					.prop("accessibilityState", props.disabled === true ? { disabled: true } : { expanded: model.open })
					.children(h.slots.trigger),
				sheet,
			)
		}
		return h.view.style({ ...s.root, ...(props.disabled === true ? s.disabled : {}) }).children(
			!borrowed && props.hideLabel !== true &&
				h.text.style(s.label).prop("importantForAccessibility", "no").children(props.label, props.required === true && h.text.style(s.mark).children(" *")),
			!borrowed && h.view.style({ ...s.field, ...(locked ? s.quiet : {}), ...(problem === null ? {} : s.invalid) }).children(
				Pressable(h, props.disabled === true ? {} : { onPress: DatePickerMessage.Opened() })
					.style({ flex: 1, flexDirection: "row", alignItems: "center", gap: theme.space.md, minHeight: theme.density.control })
					.prop("role", "button")
					.prop("accessibilityLabel", `${props.required === true ? `${props.label}, required` : props.label}, ${shown ?? t(h, "datePicker.noDate")}`)
					.prop("accessibilityHint", hint === "" ? undefined : hint)
					.prop("accessibilityState", props.disabled === true ? { disabled: true } : { expanded: model.open })
					.children(
						Icon(h, "calendar", { size: 18, color: theme.color.muted }),
						h.text.style({ ...s.value, ...(shown === null ? s.empty : {}) }).prop("numberOfLines", 1).children(shown ?? t(h, "datePicker.noDate")),
					),
				props.clearable !== false &&
					props.value !== null &&
					!locked &&
					Pressable(h, { onPress: DatePickerMessage.Cleared(), props: { ...pressFeedback(s.pressed) } })
						.style(s.clear)
						.prop("role", "button")
						.prop("accessibilityLabel", t(h, "segmentField.clearLabel", { label: props.label.toLowerCase() }))
						.children(Icon(h, "close", { size: 16, color: theme.color.muted })),
			),
			!borrowed && props.description !== undefined && h.text.style(s.description).prop("importantForAccessibility", "no").children(props.description),
			!borrowed && problem !== null && h.text.style(s.error).prop("accessibilityLiveRegion", "polite").children(problem),
			sheet,
		)
	},
})
