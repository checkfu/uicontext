import { addDays, isoInstant, wallTime, weekdayOf, zonedInstant } from "../../../dates/DateMath.ts"
import { timeZone } from "../../shared/clock.ts"
import { formatNumber } from "../../../domain/Format.ts"
import { formatTime, formatTimeRange, isoDay } from "../../../domain/Time.ts"

// How the mail client writes times, sizes and names. One place, so the list, the reader and the
// toasts read the same.

/** The reader's calendar date for an ISO time. */
export const localDay = (iso: string) =>
	isoDay(iso, timeZone)

const daysApart = (a: string, b: string) => Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86_400_000)

/** "2:40 PM" in the reader's zone. */
export const clockTime = (iso: string, locale = "en-US") => formatTime(iso, { locale }, { hour: "numeric", minute: "2-digit", timeZone })

/**
 * A list row's time: today's time, then the weekday for the past week, then the date ("Nov 3"),
 * with the year once it isn't this one.
 */
export const listTime = (iso: string, now: string, locale = "en-US") => {
	const day = localDay(iso)
	const today = localDay(now)
	if (day === today) return clockTime(iso, locale)
	const back = daysApart(today, day)
	if (back > 0 && back < 7) return formatTime(iso, { locale }, { weekday: "short", timeZone })
	return formatTime(iso, { locale }, { month: "short", day: "numeric", ...(day.slice(0, 4) === today.slice(0, 4) ? {} : { year: "numeric" }), timeZone })
}

/** "Mon, Nov 30, 2:40 PM": a message's full time, for its header. */
export const fullTime = (iso: string, now: string, locale = "en-US") => {
	const sameYear = localDay(iso).slice(0, 4) === localDay(now).slice(0, 4)
	return formatTime(iso, { locale }, { weekday: "short", month: "short", day: "numeric", ...(sameYear ? {} : { year: "numeric" }), hour: "numeric", minute: "2-digit", timeZone })
}

/** "Tomorrow, 8:00 AM", "Thu, 8:00 AM", "Dec 14, 8:00 AM": when something happens later. */
export const laterTime = (iso: string, now: string, locale = "en-US") => {
	const ahead = daysApart(localDay(iso), localDay(now))
	const time = clockTime(iso, locale)
	if (ahead === 0) return `Today, ${time}`
	if (ahead === 1) return `Tomorrow, ${time}`
	if (ahead > 1 && ahead < 7) return `${formatTime(iso, { locale }, { weekday: "short", timeZone })}, ${time}`
	return `${formatTime(iso, { locale }, { month: "short", day: "numeric", timeZone })}, ${time}`
}

/** "Thu, Dec 3 · 1:30 – 2:30 PM": an event's span. */
export const eventSpan = (start: string, end: string, locale = "en-US") => {
	const day = formatTime(start, { locale }, { weekday: "short", month: "short", day: "numeric", timeZone })
	const range = formatTimeRange(start, end, { locale, timeZone }, { hour: "numeric", minute: "2-digit" })
	return `${day} · ${range}`
}

const sizes = (n: number, locale: string) => formatNumber(n, locale, { maximumFractionDigits: 1 })
/** "820 KB", "6.3 MB" */
export const bytes = (n: number, locale = "en-US") => (n < 1024 ? `${formatNumber(n, locale)} B` : n < 1024 * 1024 ? `${formatNumber(Math.round(n / 1024), locale)} KB` : `${sizes(n / 1024 / 1024, locale)} MB`)

/** "Statement-of-wo….pdf": a file name cut in the middle, so its end and extension stay. */
export const middle = (name: string, max = 28) => {
	if (name.length <= max) return name
	const dot = name.lastIndexOf(".")
	const tail = dot > 0 && name.length - dot <= 6 ? name.slice(dot - 4) : name.slice(-8)
	return `${name.slice(0, max - tail.length - 1)}…${tail}`
}

/** When a snooze or a scheduled send can be set for, from now: later today, tomorrow, the weekend, next week. */
export const laterPresets = (now: string): ReadonlyArray<{ readonly id: string; readonly label: string; readonly at: string }> => {
	const today = localDay(now)
	const at = (day: string, time: string) => isoInstant(zonedInstant(day, time, timeZone).epochMillis)
	const hour = Number(wallTime(Date.parse(now), timeZone).time.slice(0, 2))
	const weekday = weekdayOf(today)
	const saturday = addDays(today, ((6 - weekday + 7) % 7) || 7)
	const monday = addDays(today, ((1 - weekday + 7) % 7) || 7)
	const presets = [
		...(hour < 17 ? [{ id: "later", label: "Later today", at: at(today, `${String(Math.min(hour + 3, 18)).padStart(2, "0")}:00`) }] : []),
		{ id: "tomorrow", label: "Tomorrow", at: at(addDays(today, 1), "08:00") },
		...(weekday >= 1 && weekday <= 4 ? [{ id: "weekend", label: "This weekend", at: at(saturday, "08:00") }] : []),
		{ id: "next-week", label: "Next week", at: at(monday, "08:00") },
	]
	return presets.filter((p) => p.at > now)
}

/** A preset as a menu item says it: "Tomorrow · 8:00 AM", the day left out where the name has it. */
export const presetLabel = (preset: { readonly label: string; readonly at: string }, now: string, locale = "en-US") =>
	`${preset.label} · ${laterTime(preset.at, now, locale).replace(/^(?:Today|Tomorrow), /u, "")}`
