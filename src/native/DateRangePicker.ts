import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { UiSchema } from "effect/ui"
import { Schema } from "effect"
import { DateRange, DateRangePickerEvents, DateRangePickerProps, IsoDate, presetsOf, RangePresetId, summaryOf, tapDay } from "../DateRangePicker.core.ts"
import { addDays, addMonths, boundsOf, clampDate, dateProblem, dayParts, firstDayOfWeek, formatDate, formatRange, presetOf, previousPeriod, startOfMonth, startOfWeek, weeksOf } from "../dates/DateMath.ts"
import { localeSource } from "../locale/key.ts"
import { labels, localeRead } from "../locale/labels.ts"
import { dateRangePickerLabels } from "../locale/en/dateRangePicker.ts"
import { Button } from "./Button.ts"
import { Chip } from "./Chip.ts"
import { Icon } from "./Icon.ts"
import { Sheet } from "./Sheet.ts"
import { Switch } from "./Switch.ts"
import { mix, themed, themeOf, themeSource, pressFeedback } from "./Theme.ts"

const { t } = labels(dateRangePickerLabels)

// DateRangePicker on a phone: a field that shows the period, or the preset it matches, and a sheet
// with the presets, a month of days and the comparison. A preset applies at once; on the month, a
// first tap starts the period and a second ends it, and Apply keeps it, so a report reloads once.
// The caller owns the period and whether to compare, and passes today.
//
//   DateRangePicker(h, {
//     props: { label: "Period", value: model.range, today: model.today, offerCompare: true, compare: model.compare },
//     onEmit: { RequestedChange: ({ value, compare }) => Msg.PickedPeriod({ value, compare: compare !== null }) },
//   })

const DateRangePickerMessage = UiSchema.TaggedEnum({
	Opened: {},
	Closed: {},
	PickedPreset: { preset: RangePresetId },
	PickedDay: { day: IsoDate },
	MovedMonth: { by: Schema.Number },
	ToggledCompare: { checked: Schema.Boolean },
	PressedApply: {},
})
type Message = typeof DateRangePickerMessage.Type

const DAY = 44

const styles = themed((t) => ({
	root: { gap: t.space.xs },
	label: { ...t.type.control, color: t.color.fg },
	field: {
		flexDirection: "row",
		alignItems: "center",
		gap: t.space.md,
		minHeight: t.density.control + 4,
		paddingHorizontal: t.space.lg,
		paddingVertical: t.space.xs,
		borderWidth: t.stroke.control,
		borderColor: t.color.controlLine,
		borderRadius: t.corner.control,
		backgroundColor: t.color.panel,
	},
	invalid: { borderColor: t.color.danger },
	pressed: { backgroundColor: t.color.hover },
	disabled: { opacity: t.state.disabled },
	summary: { flex: 1, minWidth: 0 },
	primary: { ...t.type.body, fontSize: t.font.lg, color: t.color.fg },
	secondary: { ...t.type.meta, color: t.color.muted },
	empty: { color: t.color.faint },
	description: { ...t.type.meta, fontWeight: t.weight.regular, color: t.color.muted },
	error: { ...t.type.meta, color: t.color.danger },
	presets: { flexGrow: 0 },
	presetRow: { flexDirection: "row", gap: t.space.xs, paddingBottom: t.space.xs },
	hint: { ...t.type.meta, color: t.color.muted, marginTop: t.space.md },
	head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: t.space.xs },
	month: { ...t.type.cardTitle, color: t.color.fg },
	step: { width: t.density.control, height: t.density.control, alignItems: "center", justifyContent: "center", borderRadius: t.corner.control },
	off: { opacity: 0.3 },
	week: { flexDirection: "row", justifyContent: "space-between" },
	weekday: { ...t.type.meta, width: DAY, textAlign: "center", color: t.color.muted, paddingVertical: t.space.xs },
	day: { width: DAY, height: DAY, alignItems: "center", justifyContent: "center", borderRadius: t.corner.pill },
	blank: { width: DAY, height: DAY },
	today: { borderWidth: t.stroke.control, borderColor: t.color.lineStrong },
	inside: { backgroundColor: mix(t.color.accent, t.color.panel, 0.14) },
	end: { backgroundColor: t.color.accent },
	dayText: { ...t.type.body, fontSize: t.font.lg, color: t.color.fg, fontVariant: ["tabular-nums"] },
	dayEnd: { color: t.color.accentFg, fontWeight: t.weight.semibold },
	dayOff: { color: t.color.faint, textDecorationLine: "line-through" },
	compare: { marginTop: t.space.md, paddingTop: t.space.md, borderTopWidth: t.stroke.hairline, borderColor: t.color.line },
} as const))

/** The props with the app's locale filled in where the caller left it out. */
const localized = (from: object, props: DateRangePickerProps): DateRangePickerProps => {
	const locale = props.locale ?? localeRead(from)?.locale
	return locale === undefined ? props : { ...props, locale }
}

// the month that shows a period's end, so one that ends today opens on today
const monthOf = (props: DateRangePickerProps, range: DateRange | null) => {
	const { min, max } = boundsOf(props)
	return startOfMonth(clampDate(range?.end ?? props.today, min, max))
}

export const DateRangePicker = Native.component({
	name: "DateRangePicker",
	props: DateRangePickerProps,
	model: Schema.Struct({
		open: Schema.Boolean,
		month: Schema.NullOr(IsoDate),
		/** the period being picked, until Apply */
		draft: Schema.NullOr(DateRange),
		/** the first tap, waiting for the last */
		anchor: Schema.NullOr(IsoDate),
		compare: Schema.Boolean,
	}),
	message: DateRangePickerMessage,
	events: DateRangePickerEvents,
	reads: { theme: themeSource, locale: localeSource },
}).make({
	init: ($) => ({ open: false, month: null, draft: null, anchor: null, compare: $.props.compare === true }),
	update: ($, message: Message) => {
		const props = localized($, $.props)
		const m = $.model
		const apply = (value: DateRange, compare: boolean) =>
			$.set({ ...m, open: false, draft: null, anchor: null, compare })
				.emit(DateRangePickerEvents.RequestedChange({ value, preset: presetOf(value, props.today)?.id ?? null, compare: compare ? previousPeriod(value) : null }))
		switch (message._tag) {
			case "Opened":
				return props.disabled === true ? m : $.set({ open: true, month: monthOf(props, props.value), draft: null, anchor: null, compare: props.compare === true })
			case "Closed":
				return $.set({ ...m, open: false, draft: null, anchor: null })
			case "PickedPreset": {
				const preset = presetsOf(props).find((x) => x.id === message.preset)
				return preset === undefined ? m : apply(preset.range, m.compare)
			}
			case "PickedDay": {
				if (props.disabled === true || dateProblem(message.day, props, props.locale) !== null) return m
				const next = tapDay(m.anchor, message.day)
				return $.set({ ...m, ...next })
			}
			case "MovedMonth":
				return $.set({ ...m, month: addMonths(m.month ?? monthOf(props, props.value), message.by) })
			case "ToggledCompare":
				return $.set({ ...m, compare: message.checked })
			case "PressedApply": {
				const current = m.draft ?? props.value
				return current === null ? $.set({ ...m, open: false }) : apply(current, m.compare)
			}
		}
	},
	view: (h, model) => {
		const props = localized(h, h.props)
		const theme = themeOf(h)
		const s = styles(theme)
		const { min, max } = boundsOf(props)
		const month = model.month ?? monthOf(props, props.value)
		const first = props.firstDayOfWeek ?? firstDayOfWeek(props.locale)
		const current = model.draft ?? props.value
		const summary = summaryOf(props)
		const presets = presetsOf(props)
		const canPrev = min === null || addDays(month, -1) >= min
		const canNext = max === null || addMonths(month, 1) <= max
		const long = (day: IsoDate) => formatDate(day, props.locale, { weekday: "long", year: "numeric", month: "long", day: "numeric" })
		const range = (r: DateRange) => formatRange(r, props.locale, { month: "short", day: "numeric", year: "numeric" })

		const day = (d: IsoDate | null, index: number) => {
			if (d === null) return h.view.key(`blank-${index}`).style(s.blank)
			const off = dateProblem(d, props, props.locale) !== null
			const isEnd = current !== null && (d === current.start || d === current.end)
			const inside = current !== null && d > current.start && d < current.end
			return Pressable(h, off ? {} : { onPress: DateRangePickerMessage.PickedDay({ day: d }), props: { ...pressFeedback(s.pressed) } })
				.key(d)
				.style({ ...s.day, ...(d === props.today ? s.today : {}), ...(inside ? s.inside : {}), ...(isEnd ? s.end : {}) })
				.prop("role", "button")
				.prop("accessibilityLabel", long(d))
				.prop("accessibilityState", off ? { selected: isEnd || inside, disabled: true } : { selected: isEnd || inside })
				.children(h.text.style({ ...s.dayText, ...(isEnd ? s.dayEnd : off ? s.dayOff : {}) }).children(String(dayParts(d).day)))
		}
		const step = (by: number, can: boolean) =>
			Pressable(h, can ? { onPress: DateRangePickerMessage.MovedMonth({ by }), props: { ...pressFeedback(s.pressed) } } : {})
				.style({ ...s.step, ...(can ? {} : s.off) })
				.prop("role", "button")
				.prop("accessibilityLabel", t(h, by < 0 ? "dateRangePicker.previousMonth" : "dateRangePicker.nextMonth"))
				.prop("accessibilityState", can ? {} : { disabled: true })
				.children(Icon(h, by < 0 ? "back" : "forward", 20))

		const said = summary === null ? t(h, "dateRangePicker.pickAPeriod") : [summary.primary, summary.secondary].filter((x) => x !== "").join(", ")
		return h.view.style({ ...s.root, ...(props.disabled === true ? s.disabled : {}) }).children(
			props.hideLabel !== true && h.text.style(s.label).prop("importantForAccessibility", "no").children(props.label),
			Pressable(h, props.disabled === true ? {} : { onPress: DateRangePickerMessage.Opened(), props: { ...pressFeedback(s.pressed) } })
				.style({ ...s.field, ...(props.error == null ? {} : s.invalid) })
				.prop("role", "button")
				.prop("accessibilityLabel", `${props.label}, ${said}`)
				.prop("accessibilityHint", [props.description, props.error ?? undefined].filter((x) => x !== undefined && x !== "").join(". ") || undefined)
				.prop("accessibilityState", props.disabled === true ? { disabled: true } : { expanded: model.open })
				.children(
					Icon(h, "calendar", { size: 18, color: theme.color.muted }),
					h.view.style(s.summary).children(
						h.text.style({ ...s.primary, ...(summary === null ? s.empty : {}) }).prop("numberOfLines", 1).children(summary?.primary ?? props.placeholder ?? t(h, "dateRangePicker.pickAPeriod")),
						summary !== null && summary.secondary !== "" && h.text.style(s.secondary).prop("numberOfLines", 1).children(summary.secondary),
					),
				),
			props.description !== undefined && h.text.style(s.description).prop("importantForAccessibility", "no").children(props.description),
			props.error != null && h.text.style(s.error).prop("accessibilityLiveRegion", "polite").children(props.error),
			Sheet(h, {
				open: model.open,
				title: props.label,
				onOpenChange: (open) => (open ? DateRangePickerMessage.Opened() : DateRangePickerMessage.Closed()),
				children: [
					presets.length > 0 &&
						h.scroll.horizontal().style(s.presets).contentContainerStyle(s.presetRow).prop("role", "toolbar").prop("accessibilityLabel", t(h, "dateRangePicker.presets")).children(
							...presets.map((preset) =>
								h.view.key(preset.id).children(Chip(h, {
									label: preset.label,
									selected: current !== null && preset.range.start === current.start && preset.range.end === current.end,
									onPress: DateRangePickerMessage.PickedPreset({ preset: preset.id }),
								}))),
						),
					h.text.style(s.hint).prop("accessibilityLiveRegion", "polite").children(
						model.anchor !== null || current === null ? t(h, "dateRangePicker.pickTheFirstDay") : range(current),
					),
					h.view.style(s.head).children(
						step(-1, canPrev),
						h.text.style(s.month).prop("role", "heading").children(formatDate(month, props.locale, { month: "long", year: "numeric" })),
						step(1, canNext),
					),
					h.view.style(s.week).prop("importantForAccessibility", "no-hide-descendants").prop("accessibilityElementsHidden", true).children(
						Array.from({ length: 7 }, (_, i) => h.text.key(`wd-${i}`).style(s.weekday).children(formatDate(addDays(startOfWeek(month, first), i), props.locale, { weekday: "narrow" }))),
					),
					...weeksOf(month, first).map((week, w) => h.view.key(`week-${w}`).style(s.week).children(week.map(day))),
					props.offerCompare === true &&
						h.view.style(s.compare).children(Switch(h, {
							checked: model.compare,
							label: t(h, "dateRangePicker.compareWithThePeriod"),
							...(current === null ? {} : { description: range(previousPeriod(current)) }),
							onToggle: (checked) => DateRangePickerMessage.ToggledCompare({ checked }),
						})),
				],
				footer: [
					Button(h, { label: t(h, "dateRangePicker.cancel"), onPress: DateRangePickerMessage.Closed() }),
					Button(h, { label: t(h, "dateRangePicker.apply"), tone: "accent", onPress: DateRangePickerMessage.PressedApply() }),
				],
			}),
		)
	},
})
