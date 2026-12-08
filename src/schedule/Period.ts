import { Schema } from "effect"
import { addDays, epochDay, type IsoDate, startOfWeek, weekdayOf } from "../dates/DateMath.ts"

// The span a time grid shows, with no host: which days, how far Previous and Next move, and the
// title above it. The browser's grid (./TimeGrid.ts) and a phone's (../native/TimeGrid.ts) share it.

export const TimeGridView = /* @__PURE__ */ Schema.Literals(["day", "3day", "workweek", "week"])
export type TimeGridView = typeof TimeGridView.Type

const DAY_MS = 86_400_000

/** The days a view shows around `date`. */
export const daysOf = (date: IsoDate, view: TimeGridView, weekStart: number, narrow = false): ReadonlyArray<IsoDate> => {
	if (narrow || view === "day") return [date]
	if (view === "3day") return [date, addDays(date, 1), addDays(date, 2)]
	const first = startOfWeek(date, weekStart)
	const week = Array.from({ length: 7 }, (_, i) => addDays(first, i))
	return view === "week" ? week : week.filter((d) => weekdayOf(d) >= 1 && weekdayOf(d) <= 5)
}

/** How far Previous and Next move, in days. */
export const periodDays = (view: TimeGridView, narrow = false) => (narrow || view === "day" ? 1 : view === "3day" ? 3 : 7)

/** "Wednesday, December 9, 2026" for a day, "December 2026" for days in one month, else the range. */
export const periodTitle = (days: ReadonlyArray<IsoDate>, locale?: string) => {
	const first = days[0]!
	const last = days.at(-1)!
	const f = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale, { ...options, timeZone: "UTC" })
	if (days.length === 1) return f({ weekday: "long", month: "long", day: "numeric", year: "numeric" }).format(epochDay(first) * DAY_MS)
	if (first.slice(0, 7) === last.slice(0, 7)) return f({ month: "long", year: "numeric" }).format(epochDay(first) * DAY_MS)
	return f({ month: "short", day: "numeric", year: "numeric" }).formatRange(epochDay(first) * DAY_MS, epochDay(last) * DAY_MS)
}
