import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { UiSchema } from "effect/ui"
import { Schema } from "effect"
import { DatePickerEvents, DatePickerProps, openingMonth, rulesOf } from "../DatePicker.core.ts"
import {
	addDays,
	addMonths,
	boundsOf,
	dateProblem,
	firstDayOfWeek,
	formatDate,
	IsoDate,
	parseDate,
	partsOf,
	startOfMonth,
	startOfWeek,
	daysInMonth,
} from "../dates/DateMath.ts"
import { localeSource } from "../locale/key.ts"
import { labels, localeRead } from "../locale/labels.ts"
import { datePickerLabels } from "../locale/en/datePicker.ts"
import { segmentFieldLabels } from "../locale/en/segmentField.ts"
import { Button } from "./Button.ts"
import { Icon } from "./Icon.ts"
import { Sheet } from "./Sheet.ts"
import { themed, themeOf, themeSource } from "./Theme.ts"

const { t } = labels({ ...datePickerLabels, ...segmentFieldLabels })

// DatePicker on a phone: a field that shows the day, and a sheet with a month of days to pick from.
// The sheet also takes typed words ("tomorrow", "next fri", "in 2 weeks"), steps by month, and has
// Today. Days outside `min` and `max`, and unavailable ones, can't be picked. The caller owns the
// value (an ISO day or null) and today, which the picker never reads from the clock.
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
})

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
	disabled: { opacity: 0.5 },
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
	today: { borderWidth: t.stroke.control, borderColor: t.color.lineStrong },
	picked: { backgroundColor: t.color.accent },
	dayText: { ...t.type.body, fontSize: t.font.lg, color: t.color.fg, fontVariant: ["tabular-nums"] },
	dayPicked: { color: t.color.accentFg, fontWeight: t.weight.semibold },
	dayOff: { color: t.color.faint, textDecorationLine: "line-through" },
} as const))

/** The days of `month` in weeks starting on `first`, with null before the 1st and after the last. */
const weeksOf = (month: IsoDate, first: number): ReadonlyArray<ReadonlyArray<IsoDate | null>> => {
	const { year, month: m } = partsOf(month)!
	const start = startOfWeek(month, first)
	const last = addDays(month, daysInMonth(year, m) - 1)
	const weeks: Array<Array<IsoDate | null>> = []
	for (let day = start; day <= last; day = addDays(day, 7)) {
		weeks.push(Array.from({ length: 7 }, (_, i) => {
			const d = addDays(day, i)
			return d < month || d > last ? null : d
		}))
	}
	return weeks
}

export const DatePicker = Native.component({
	name: "DatePicker",
	props: DatePickerProps,
	model: Schema.Struct({ open: Schema.Boolean, month: Schema.NullOr(IsoDate), text: Schema.String }),
	message: DatePickerMessage,
	events: DatePickerEvents,
	reads: { theme: themeSource, locale: localeSource },
}).make({
	init: () => ({ open: false, month: null, text: "" }),
	update: ($, message: Message) => {
		const props = localized($, $.props)
		const locked = props.disabled === true || props.readOnly === true
		const pick = (value: IsoDate | null) => {
			const closed = $.set({ open: false, month: null, text: "" })
			return value === props.value ? closed : closed.emit(DatePickerEvents.RequestedChange({ value }))
		}
		const shown = $.model.month ?? openingMonth(props)
		const parse = (text: string) => parseDate(text, { locale: props.locale, today: props.today, firstDay: props.firstDayOfWeek })
		switch (message._tag) {
			case "Opened":
				return props.disabled === true ? $.model : $.set({ open: true, month: openingMonth(props), text: "" })
			case "Closed":
				return $.set({ ...$.model, open: false })
			case "MovedMonth":
				return $.set({ ...$.model, month: addMonths(shown, message.by) })
			case "PickedDay":
				return locked || dateProblem(message.day, rulesOf(props), props.locale) !== null ? $.model : pick(message.day)
			case "PickedToday":
				return locked || dateProblem(props.today, rulesOf(props), props.locale) !== null ? $.model : pick(props.today)
			case "Cleared":
				return locked ? $.model : pick(null)
			case "Typed": {
				const day = parse(message.text)
				// the month follows what's typed, so the day shows before it's picked
				return $.set({ ...$.model, text: message.text, month: day === null ? $.model.month : startOfMonth(day) })
			}
			case "Submitted": {
				const day = parse($.model.text)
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
		const shown = props.value === null ? null : formatDate(props.value, props.locale, { dateStyle: "medium" })
		const problem = props.error ?? null
		const hint = [props.description, problem ?? undefined].filter((line) => line !== undefined && line !== "").join(". ")
		const typed = model.text.trim() === "" ? null : parseDate(model.text, { locale: props.locale, today: props.today, firstDay: props.firstDayOfWeek })
		const typedProblem = typed === null ? null : dateProblem(typed, rulesOf(props), props.locale)
		const canPrev = min === null || addDays(month, -1) >= min
		const canNext = max === null || addMonths(month, 1) <= max
		const long = (day: IsoDate) => formatDate(day, props.locale, { weekday: "long", year: "numeric", month: "long", day: "numeric" })

		const day = (d: IsoDate | null, index: number) => {
			if (d === null) return h.view.key(`blank-${index}`).style(s.blank)
			const picked = d === props.value
			const off = dateProblem(d, rulesOf(props), props.locale) !== null
			const today = d === props.today
			return Pressable(h, off || locked ? {} : { onPress: DatePickerMessage.PickedDay({ day: d }), props: { pressedStyle: s.pressed } })
				.key(d)
				.style({ ...s.day, ...(today ? s.today : {}), ...(picked ? s.picked : {}) })
				.prop("role", "button")
				.prop("accessibilityLabel", today ? `${t(h, "datePicker.today")}, ${long(d)}` : long(d))
				.prop("accessibilityState", off ? { selected: picked, disabled: true } : { selected: picked })
				.children(h.text.style({ ...s.dayText, ...(picked ? s.dayPicked : off ? s.dayOff : {}) }).children(String(partsOf(d)!.day)))
		}
		const step = (by: number, can: boolean) =>
			Pressable(h, can ? { onPress: DatePickerMessage.MovedMonth({ by }), props: { pressedStyle: s.pressed } } : {})
				.style({ ...s.step, ...(can ? {} : s.off) })
				.prop("role", "button")
				.prop("accessibilityLabel", t(h, by < 0 ? "datePicker.previousMonth" : "datePicker.nextMonth"))
				.prop("accessibilityState", can ? {} : { disabled: true })
				.children(Icon(h, by < 0 ? "back" : "forward", 20))

		return h.view.style({ ...s.root, ...(props.disabled === true ? s.disabled : {}) }).children(
			props.hideLabel !== true &&
				h.text.style(s.label).prop("importantForAccessibility", "no").children(props.label, props.required === true && h.text.style(s.mark).children(" *")),
			h.view.style({ ...s.field, ...(locked ? s.quiet : {}), ...(problem === null ? {} : s.invalid) }).children(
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
					Pressable(h, { onPress: DatePickerMessage.Cleared(), props: { pressedStyle: s.pressed } })
						.style(s.clear)
						.prop("role", "button")
						.prop("accessibilityLabel", t(h, "segmentField.clearLabel", { label: props.label.toLowerCase() }))
						.children(Icon(h, "close", { size: 16, color: theme.color.muted })),
			),
			props.description !== undefined && h.text.style(s.description).prop("importantForAccessibility", "no").children(props.description),
			problem !== null && h.text.style(s.error).prop("accessibilityLiveRegion", "polite").children(problem),
			Sheet(h, {
				open: model.open,
				title: props.label,
				onOpenChange: (open) => (open ? DatePickerMessage.Opened() : DatePickerMessage.Closed()),
				children: [
					props.typing !== false &&
						props.readOnly !== true &&
						h.view.children(
							h.input
								.style(s.typed)
								.value(model.text)
								.placeholder(t(h, "datePicker.typeADateLike"))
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
								.children(model.text.trim() === "" ? "" : typed === null ? t(h, "datePicker.notADateYet") : (typedProblem ?? long(typed))),
						),
					h.view.style(s.head).children(
						step(-1, canPrev),
						h.text.style(s.month).prop("role", "heading").children(formatDate(month, props.locale, { month: "long", year: "numeric" })),
						step(1, canNext),
					),
					h.view.style(s.week).prop("importantForAccessibility", "no-hide-descendants").prop("accessibilityElementsHidden", true).children(
						Array.from({ length: 7 }, (_, i) => {
							const d = addDays(startOfWeek(month, first), i)
							return h.text.key(`wd-${i}`).style(s.weekday).children(formatDate(d, props.locale, { weekday: "narrow" }))
						}),
					),
					...weeksOf(month, first).map((week, w) => h.view.key(`week-${w}`).style(s.week).children(week.map(day))),
				],
				footer: [
					dateProblem(props.today, rulesOf(props), props.locale) === null && props.readOnly !== true && Button(h, { label: t(h, "datePicker.today"), onPress: DatePickerMessage.PickedToday() }),
					Button(h, { label: t(h, "datePicker.done"), tone: "accent", onPress: DatePickerMessage.Closed() }),
				],
			}),
		)
	},
})
