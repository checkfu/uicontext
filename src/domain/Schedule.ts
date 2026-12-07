import { Schema } from "effect"

// Work an agent does on its own, on a schedule, with no host: the data, the sentence that says it,
// and when it runs next. Each host draws the card and the form its own way.

export const ScheduleRepeat = /* @__PURE__ */ Schema.Literals(["once", "daily", "weekdays", "weekly", "monthly"])
export type ScheduleRepeat = typeof ScheduleRepeat.Type

export const Schedule = /* @__PURE__ */ Schema.Struct({
	repeat: ScheduleRepeat,
	/** "HH:MM", 24-hour, in the reader's time zone */
	time: Schema.String,
	/** weekly: the weekday, 0 for Sunday; monthly: the date, 1 to 28 */
	day: Schema.optional(Schema.Number),
	/** once: the date, "YYYY-MM-DD" */
	date: Schema.optional(Schema.String),
})
export type Schedule = typeof Schedule.Type

export const ScheduledTask = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	title: Schema.String,
	/** what the agent does each time, in the person's words */
	instruction: Schema.String,
	schedule: Schedule,
	paused: Schema.Boolean,
	/** ISO 8601: when it last ran */
	lastRun: Schema.optional(Schema.String),
})
export type ScheduledTask = typeof ScheduledTask.Type

export const ScheduleDraft = /* @__PURE__ */ Schema.Struct({ title: Schema.String, instruction: Schema.String, schedule: Schedule })
export type ScheduleDraft = typeof ScheduleDraft.Type

export const weekdays = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const

export const ordinal = (n: number) => {
	const rule = new Intl.PluralRules("en-US", { type: "ordinal" }).select(n)
	return `${n}${{ one: "st", two: "nd", few: "rd", other: "th", zero: "th", many: "th" }[rule]}`
}

/** "9:00 AM" from "09:00". */
export const formatClock = (time: string, locale = "en-US") => {
	const [hours, minutes] = time.split(":").map(Number)
	if (hours === undefined || minutes === undefined || Number.isNaN(hours) || Number.isNaN(minutes)) return time
	return new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit", timeZone: "UTC" }).format(new Date(Date.UTC(2000, 0, 1, hours, minutes)))
}

const formatDate = (date: string, locale = "en-US") => {
	const [y, m, d] = date.split("-").map(Number)
	if (y === undefined || m === undefined || d === undefined) return date
	return new Intl.DateTimeFormat(locale, { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, d)))
}

/** The schedule as a sentence: "Every Friday at 9:00 AM", "Once, Dec 8 at 8:00 AM". */
export const scheduleSentence = (schedule: Schedule, locale = "en-US") => {
	const at = `at ${formatClock(schedule.time, locale)}`
	switch (schedule.repeat) {
		case "once": return `Once, ${schedule.date === undefined ? "date not set" : formatDate(schedule.date, locale)} ${at}`
		case "daily": return `Every day ${at}`
		case "weekdays": return `Every weekday ${at}`
		case "weekly": return `Every ${weekdays[schedule.day ?? 1] ?? "Monday"} ${at}`
		case "monthly": return `On the ${ordinal(schedule.day ?? 1)} of every month ${at}`
	}
}

/** The schedule as a label: "Once", "Daily", "Weekdays", "Weekly", "Monthly". */
export const scheduleShort = (schedule: Schedule) =>
	({ once: "Once", daily: "Daily", weekdays: "Weekdays", weekly: "Weekly", monthly: "Monthly" })[schedule.repeat]

/** The wall-clock parts of an instant in a time zone. */
const wall = (ms: number, timeZone: string) => {
	const parts = new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", weekday: "short" })
		.formatToParts(new Date(ms))
	const get = (type: string) => parts.find((p) => p.type === type)?.value ?? ""
	return { year: Number(get("year")), month: Number(get("month")), day: Number(get("day")), hour: Number(get("hour")), minute: Number(get("minute")), weekday: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(get("weekday")) }
}

/** The instant a wall-clock time happens in a time zone. */
const instant = (year: number, month: number, day: number, hour: number, minute: number, timeZone: string) => {
	const guess = Date.UTC(year, month - 1, day, hour, minute)
	const seen = wall(guess, timeZone)
	const offset = Date.UTC(seen.year, seen.month - 1, seen.day, seen.hour, seen.minute) - guess
	return guess - offset
}

/** When the schedule runs next after `now`, as ISO 8601, or undefined when it won't (a past date). */
export const nextRun = (schedule: Schedule, now: string, timeZone = "UTC"): string | undefined => {
	const from = Date.parse(now)
	if (Number.isNaN(from)) return undefined
	const [hour = 9, minute = 0] = schedule.time.split(":").map(Number)
	if (schedule.repeat === "once") {
		const [y, m, d] = (schedule.date ?? "").split("-").map(Number)
		if (y === undefined || m === undefined || d === undefined || Number.isNaN(y)) return undefined
		const at = instant(y, m, d, hour, minute, timeZone)
		return at > from ? new Date(at).toISOString() : undefined
	}
	const today = wall(from, timeZone)
	for (let offset = 0; offset < 62; offset++) {
		const day = new Date(Date.UTC(today.year, today.month - 1, today.day + offset))
		const weekday = day.getUTCDay()
		const date = day.getUTCDate()
		const fits = schedule.repeat === "daily"
			|| (schedule.repeat === "weekdays" && weekday >= 1 && weekday <= 5)
			|| (schedule.repeat === "weekly" && weekday === (schedule.day ?? 1))
			|| (schedule.repeat === "monthly" && date === (schedule.day ?? 1))
		if (!fits) continue
		const at = instant(day.getUTCFullYear(), day.getUTCMonth() + 1, date, hour, minute, timeZone)
		if (at > from) return new Date(at).toISOString()
	}
	return undefined
}
