import { Pressable } from "@effect/ui-native/kit/Pressable"
import type * as Native from "@effect/ui-native/Native"
import { firstDayOfWeek, type IsoTime } from "../dates/DateMath.ts"
import { overnight, weekdayName, weekOrder, withDay, type WeeklyHours as Hours } from "../domain/WeeklyHours.ts"
import { labels, localeRead } from "../locale/labels.ts"
import { weeklyHoursLabels } from "../locale/en/weeklyHours.ts"
import { a11yState } from "./AccessibilityState.ts"
import { themed, themeOf, pressFeedback } from "./Theme.ts"
import { TimePicker } from "./TimePicker.ts"

export { daysSummary, hoursSummary, overnight, weekOrder, WeeklyHours as WeeklyHoursValue, withDay, withinHours, workingHours } from "../domain/WeeklyHours.ts"

const { t } = labels(weeklyHoursLabels)

// WeeklyHours on a phone: the same as the browser's (../WeeklyHours.ts). A row of round day buttons
// a thumb can hit, then From and To, each opening the times in a sheet. A `to` before `from` runs
// past midnight, and it says so.
//
//   WeeklyHours(h, { label: "Delivery schedule", value: model.hours, onChange: (hours) => Msg.ChangedHours({ hours }) })

export interface WeeklyHoursOptions<M> {
	/** Names it among others in the same view. */
	readonly key?: string | undefined
	/** The group's name: "Delivery schedule". */
	readonly label: string
	/** Leave the label to screen readers, for a screen whose title already names it. */
	readonly hideLabel?: boolean | undefined
	/** A line under the label. */
	readonly description?: string | undefined
	readonly value: Hours
	/** The whole new value: store it and pass it back as `value`. */
	readonly onChange: (value: Hours) => M
	/** A 12-hour clock with AM and PM; the reader's clock when left out. */
	readonly hour12?: boolean | undefined
	/** Minutes between the times offered; 30 by default. */
	readonly step?: number | undefined
	/** The day the week starts on, 0 for Sunday; the reader's when left out. */
	readonly firstDay?: number | undefined
	readonly disabled?: boolean | undefined
	/** names it for tests: `Locator.testId(...)`; each day is `<testID>-day-<n>` */
	readonly testID?: string | undefined
}

const styles = themed((t) => ({
	root: { gap: t.space.lg },
	label: { ...t.type.control, color: t.color.fg },
	description: { ...t.type.body, color: t.color.muted, marginTop: -t.space.md },
	days: { flexDirection: "row", flexWrap: "wrap", gap: t.space.sm },
	day: {
		alignItems: "center",
		justifyContent: "center",
		width: t.density.control,
		height: t.density.control,
		borderWidth: t.stroke.control,
		borderColor: t.color.lineStrong,
		borderRadius: t.corner.pill,
	},
	on: { backgroundColor: t.color.accent, borderColor: t.color.accent },
	pressed: { backgroundColor: t.color.pressed, transform: [{ scale: t.motion.press }] },
	pressedOn: { backgroundColor: t.color.accentDeep, borderColor: t.color.accentDeep, transform: [{ scale: t.motion.press }] },
	disabled: { opacity: t.state.disabled },
	letter: { ...t.type.control, color: t.color.muted },
	letterOn: { color: t.color.accentFg },
	times: { flexDirection: "row", gap: t.space.md },
	time: { flex: 1, minWidth: 0, gap: t.space.xs },
	timeLabel: { ...t.type.control, color: t.color.fg },
	note: { ...t.type.body, color: t.color.muted },
} as const))

/** The days a week runs as round buttons, and the hours between two times. */
export const WeeklyHours = <M>(h: Native.H<M>, options: WeeklyHoursOptions<M>) => {
	const s = styles(themeOf(h))
	const locale = localeRead(h)?.locale
	const value = options.value
	const disabled = options.disabled === true
	const base = options.testID ?? `weekly-${(options.key ?? options.label).toLowerCase().replaceAll(/[^a-z0-9]+/gu, "-")}`
	const time = (edge: "from" | "to", at: IsoTime) =>
		h.view.style(s.time).children(
			// its own label: a required picker marks itself with a *, and hours always have both ends
			h.text.style(s.timeLabel).prop("importantForAccessibility", "no").children(t(h, edge === "from" ? "weeklyHours.from" : "weeklyHours.to")),
			TimePicker(h, {
				key: `${base}-${edge}`,
				props: {
					label: t(h, edge === "from" ? "weeklyHours.from" : "weeklyHours.to"),
					value: at,
					hideLabel: true,
					step: options.step ?? 30,
					required: true,
					disabled,
					...(options.hour12 === undefined ? {} : { hour12: options.hour12 }),
					...(locale === undefined ? {} : { locale }),
				},
				onEmit: { RequestedChange: ({ value: picked }) => (picked === null || picked === at ? undefined : options.onChange({ ...value, [edge]: picked })) },
			}),
		)
	const root = h.view
		.style(s.root)
		.prop("role", "group")
		.prop("accessibilityLabel", options.label)
		.prop("accessibilityHint", options.description)
		.prop("testID", base)
		.children(
			options.hideLabel !== true && h.text.style(s.label).prop("importantForAccessibility", "no").children(options.label),
			options.description !== undefined && h.text.style(s.description).prop("importantForAccessibility", "no").children(options.description),
			h.view.style(s.days).prop("role", "group").prop("accessibilityLabel", t(h, "weeklyHours.days")).children(
				weekOrder(options.firstDay ?? firstDayOfWeek(locale)).map((d) => {
					const on = value.days.includes(d)
					// a disabled Pressable would replace the state with its own, so a disabled day just has no press
					return Pressable(h, disabled ? {} : { onPress: options.onChange(withDay(value, d)), props: { ...pressFeedback(on ? s.pressedOn : s.pressed), hitSlop: 2 } })
						.key(String(d))
						.style({ ...s.day, ...(on ? s.on : {}), ...(disabled ? s.disabled : {}) })
						.prop("role", "checkbox")
						.prop("accessibilityLabel", weekdayName(d, locale, "long"))
						.prop("accessibilityState", a11yState(disabled ? { checked: on, disabled: true } : { checked: on }))
						.prop("testID", `${base}-day-${d}`)
						.children(h.text.style({ ...s.letter, ...(on ? s.letterOn : {}) }).prop("importantForAccessibility", "no").children(weekdayName(d, locale, "narrow")))
				}),
			),
			h.view.style(s.times).children(time("from", value.from), time("to", value.to)),
			overnight(value) && h.text.style(s.note).prop("accessibilityLiveRegion", "polite").children(t(h, "weeklyHours.nextDay")),
		)
	return options.key === undefined ? root : root.key(options.key)
}
