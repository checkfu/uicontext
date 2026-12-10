import { Schema } from "effect"
import { firstDayOfWeek, formatTimeOfDay, IsoTime, uses12Hour } from "../dates/DateMath.ts"
import { formatList } from "./Format.ts"
import { labels, localeRead } from "../locale/labels.ts"
import { weeklyHoursLabels } from "../locale/en/weeklyHours.ts"

const { t } = labels(weeklyHoursLabels)

// Weekly hours: the days of the week something runs and the hours it runs between, the same on each
// day. Notifications delivered only in working hours, a bot that answers on weekdays, a quiet window
// at night. `from` and `to` are HH:mm on a 24-hour clock; a `to` at or before `from` runs past
// midnight into the next day, and the same time twice is the whole day.

export const WeeklyHours = /* @__PURE__ */ Schema.Struct({
	/** the days it runs, 0 for Sunday to 6 for Saturday */
	days: Schema.Array(Schema.Int),
	from: IsoTime,
	to: IsoTime,
})
export type WeeklyHours = typeof WeeklyHours.Type

/** Monday to Friday, 9:00 to 17:00. */
export const workingHours: WeeklyHours = { days: [1, 2, 3, 4, 5], from: "09:00", to: "17:00" }

/** The seven days in the order a week runs from `firstDay` (0 for Sunday). */
export const weekOrder = (firstDay: number): ReadonlyArray<number> => Array.from({ length: 7 }, (_, i) => (firstDay + i) % 7)

/** The value with `day` turned on or off; days stay in order, Sunday first. */
export const withDay = (value: WeeklyHours, day: number): WeeklyHours => ({
	...value,
	days: value.days.includes(day) ? value.days.filter((d) => d !== day) : [...value.days, day].sort((a, b) => a - b),
})

/** The hours end the day after they start: 22:00 to 07:00. */
export const overnight = (value: Pick<WeeklyHours, "from" | "to">) => value.to < value.from

/** Whether the hours are running at `time` on `day`; overnight hours count on the morning after. */
export const withinHours = (value: WeeklyHours, day: number, time: IsoTime): boolean => {
	if (value.from === value.to) return value.days.includes(day)
	if (!overnight(value)) return value.days.includes(day) && time >= value.from && time < value.to
	return (value.days.includes(day) && time >= value.from) || (value.days.includes((day + 6) % 7) && time < value.to)
}

/** "Monday", "Mon" or "M" in the reader's language; 2024-01-07 was a Sunday. */
export const weekdayName = (day: number, locale: string | undefined, width: "long" | "short" | "narrow") =>
	new Intl.DateTimeFormat(locale, { weekday: width, timeZone: "UTC" }).format(Date.UTC(2024, 0, 7 + day))

const same = (a: ReadonlyArray<number>, b: ReadonlyArray<number>) => a.length === b.length && b.every((d) => a.includes(d))

/** "Weekdays", "Every day", or the days in the reader's week order: "Mon, Wed and Fri". */
export const daysSummary = (from: object, days: ReadonlyArray<number>, firstDay?: number): string => {
	const locale = localeRead(from)?.locale
	if (days.length === 0) return t(from, "weeklyHours.noDays")
	if (days.length === 7) return t(from, "weeklyHours.everyDay")
	if (same(days, [1, 2, 3, 4, 5])) return t(from, "weeklyHours.weekdays")
	if (same(days, [0, 6])) return t(from, "weeklyHours.weekends")
	const order = weekOrder(firstDay ?? firstDayOfWeek(locale))
	return formatList(order.filter((d) => days.includes(d)).map((d) => weekdayName(d, locale, "short")), locale)
}

/**
 * The hours in a few words, for the row that opens them: "Weekdays, 9:00 AM – 5:00 PM". `from` is the
 * caller's `h` or `$`, for the reader's language and clock.
 */
export const hoursSummary = (from: object, value: WeeklyHours, options: { readonly hour12?: boolean; readonly firstDay?: number } = {}): string => {
	const locale = localeRead(from)?.locale
	const hour12 = options.hour12 ?? uses12Hour(locale)
	const days = daysSummary(from, value.days, options.firstDay)
	if (value.days.length === 0) return days
	if (value.from === value.to) return t(from, "weeklyHours.allDay", { days })
	return t(from, "weeklyHours.summary", { days, from: formatTimeOfDay(value.from, locale, hour12), to: formatTimeOfDay(value.to, locale, hour12) })
}
