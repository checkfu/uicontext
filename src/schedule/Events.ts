import { Schema } from "effect"
import {
	addDays,
	addMonths,
	dayParts,
	daysInMonth,
	epochDay,
	instantMillis,
	IsoDate,
	isoInstant,
	partsOf,
	TimeZoneId,
	wallTime,
	weekdayOf,
	zonedInstant,
} from "../dates/DateMath.ts"

// Events on a calendar, as data. A timed event is two instants (ISO, UTC) and the zone it was set in;
// an all-day event is two days, the last one included. A repeating event keeps its clock time in
// its own zone, so a 9:00 stand-up in New York stays at 9:00 there across a clock change, and moves
// an hour for someone in London that week. `expandEvents` turns events into the occurrences a view
// draws: one per day a repeat lands on, minus the days skipped, with any occurrence moved on its own.

export const EventColor = /* @__PURE__ */ Schema.Literals(["gray", "red", "orange", "yellow", "green", "blue", "indigo", "purple"]).annotate({
	description: "One of the theme's choice colors",
})
export type EventColor = typeof EventColor.Type
export const eventColors: ReadonlyArray<EventColor> = EventColor.literals

export const Weekday = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 6 })).annotate({ description: "0 is Sunday, 6 is Saturday" })
export type Weekday = typeof Weekday.Type

export const Frequency = /* @__PURE__ */ Schema.Literals(["daily", "weekly", "monthly"])
export type Frequency = typeof Frequency.Type

/** How an event repeats: a subset of RFC 5545 rules, the ones people pick from a menu. */
export const Recurrence = /* @__PURE__ */ Schema.Struct({
	freq: Frequency,
	/** every `interval` days, weeks or months; 1 by default */
	interval: Schema.optional(Schema.Int.check(Schema.isGreaterThanOrEqualTo(1))),
	/** for weekly: the weekdays it falls on; the start's weekday by default */
	byDay: Schema.optional(Schema.Array(Weekday)),
	/** the last day it can fall on, in the event's zone */
	until: Schema.optional(IsoDate),
	/** how many times it happens in all */
	count: Schema.optional(Schema.Int.check(Schema.isGreaterThanOrEqualTo(1))),
}).annotate({ description: "Daily, weekly on some weekdays, or monthly on the start's day of the month" })
export type Recurrence = typeof Recurrence.Type

export const GuestResponse = /* @__PURE__ */ Schema.Literals(["accepted", "declined", "tentative", "pending"])
export type GuestResponse = typeof GuestResponse.Type

export const Guest = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	name: Schema.String,
	email: Schema.optional(Schema.String),
	response: Schema.optional(GuestResponse),
	/** the person who set it up */
	organizer: Schema.optional(Schema.Boolean),
})
export type Guest = typeof Guest.Type

/** One occurrence of a repeating event moved on its own, by the day it would have fallen on. */
export const MovedOccurrence = /* @__PURE__ */ Schema.Struct({ date: IsoDate, start: Schema.String, end: Schema.String })
export type MovedOccurrence = typeof MovedOccurrence.Type

export const ScheduleEvent = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	title: Schema.String,
	/** an ISO instant; for an all-day event, its first day */
	start: Schema.String,
	/** an ISO instant after `start`; for an all-day event, its last day (included) */
	end: Schema.String,
	allDay: Schema.optional(Schema.Boolean),
	/** the zone it was set in: a repeat keeps its clock time there */
	timeZone: TimeZoneId,
	color: Schema.optional(EventColor),
	/** whose calendar it's on: a person's or a room's id */
	calendar: Schema.optional(Schema.String),
	location: Schema.optional(Schema.String),
	/** a video call link */
	video: Schema.optional(Schema.String),
	description: Schema.optional(Schema.String),
	guests: Schema.optional(Schema.Array(Guest)),
	repeat: Schema.optional(Recurrence),
	/** days a repeat skips (an occurrence deleted on its own) */
	skipped: Schema.optional(Schema.Array(IsoDate)),
	/** occurrences moved on their own */
	moved: Schema.optional(Schema.Array(MovedOccurrence)),
	/** shows as free: it doesn't block a booking or a "find a time" */
	free: Schema.optional(Schema.Boolean),
	/** why it can't be changed here: "Owned by Priya" */
	locked: Schema.optional(Schema.String),
})
export type ScheduleEvent = typeof ScheduleEvent.Type

/** One time an event happens: what a view draws. */
export const Occurrence = /* @__PURE__ */ Schema.Struct({
	/** the event's id, or `id:date` for one occurrence of a repeat */
	id: Schema.String,
	event: Schema.String,
	/** the day a repeat put it on, before any move */
	date: Schema.optional(IsoDate),
	title: Schema.String,
	start: Schema.String,
	end: Schema.String,
	allDay: Schema.optional(Schema.Boolean),
	color: Schema.optional(EventColor),
	calendar: Schema.optional(Schema.String),
	location: Schema.optional(Schema.String),
	video: Schema.optional(Schema.String),
	repeats: Schema.optional(Schema.Boolean),
	free: Schema.optional(Schema.Boolean),
	locked: Schema.optional(Schema.String),
	/** a declined or tentative invite reads quieter */
	response: Schema.optional(GuestResponse),
})
export type Occurrence = typeof Occurrence.Type

const MINUTE = 60_000
const DAY = 86_400_000

/** Milliseconds of an ISO instant; NaN when it isn't one. */
export const millis = (iso: string): number => instantMillis(iso) ?? Number.NaN

/** The id of an event's occurrence on `date`. */
export const occurrenceId = (event: string, date: IsoDate) => `${event}:${date}`

/** The event and the day an occurrence id names: "standup:2026-12-07" → standup, 2026-12-07. */
export const parseOccurrenceId = (id: string): { readonly event: string; readonly date: IsoDate | null } => {
	const match = /^(.*):(\d{4}-\d{2}-\d{2})$/u.exec(id)
	return match === null ? { event: id, date: null } : { event: match[1]!, date: match[2]! }
}

/** The days a repeat lands on, from its first, in order, up to `last` (included). */
export const recurrenceDates = (first: IsoDate, rule: Recurrence, last: IsoDate, limit = 1000): ReadonlyArray<IsoDate> => {
	const interval = rule.interval ?? 1
	const end = rule.until !== undefined && rule.until < last ? rule.until : last
	const out: Array<IsoDate> = []
	const max = Math.min(limit, rule.count ?? Number.POSITIVE_INFINITY)
	// counted from the first day, even ones before the window, so `count` means the same anywhere
	const push = (date: IsoDate) => {
		if (date < first) return true
		if (date > end || out.length >= max) return false
		out.push(date)
		return true
	}
	switch (rule.freq) {
		case "daily": {
			for (let d = first; push(d); d = addDays(d, interval));
			break
		}
		case "weekly": {
			const days = [...new Set(rule.byDay !== undefined && rule.byDay.length > 0 ? rule.byDay : [weekdayOf(first)])]
				// weeks start on Monday, as RFC 5545 assumes
				.map((day) => (day + 6) % 7)
				.sort((a, b) => a - b)
			const monday = addDays(first, -((weekdayOf(first) + 6) % 7))
			outer: for (let week = monday; week <= end; week = addDays(week, 7 * interval)) {
				for (const offset of days) if (!push(addDays(week, offset))) break outer
			}
			break
		}
		case "monthly": {
			const parts = dayParts(first)
			for (let k = 0; ; k += interval) {
				const month = addMonths(`${first.slice(0, 8)}01`, k)
				const { year, month: m } = dayParts(month)
				if (month > end) break
				// a month without the day (the 31st in April) is skipped, as RFC 5545 says
				if (parts.day > daysInMonth(year, m)) continue
				if (!push(`${month.slice(0, 8)}${String(parts.day).padStart(2, "0")}`)) break
			}
			break
		}
	}
	return out
}

/** Every occurrence of the events that overlaps `[from, to)`, two instants, in start order. */
export const expandEvents = (events: ReadonlyArray<ScheduleEvent>, from: string, to: string): ReadonlyArray<Occurrence> => {
	const lo = millis(from)
	const hi = millis(to)
	const out: Array<Occurrence> = []
	for (const event of events) for (const occurrence of expandEvent(event, lo, hi)) out.push(occurrence)
	return out.sort((a, b) => millis(startInstant(a)) - millis(startInstant(b)) || a.id.localeCompare(b.id))
}

/** An occurrence's start as an instant; an all-day one's is its first day at midnight UTC. */
const startInstant = (o: { readonly start: string; readonly allDay?: boolean | undefined }) => (o.allDay === true ? `${o.start}T00:00:00Z` : o.start)

const base = (event: ScheduleEvent): Omit<Occurrence, "id" | "start" | "end" | "date"> => ({
	event: event.id,
	title: event.title,
	...(event.allDay === true ? { allDay: true } : {}),
	...(event.color === undefined ? {} : { color: event.color }),
	...(event.calendar === undefined ? {} : { calendar: event.calendar }),
	...(event.location === undefined ? {} : { location: event.location }),
	...(event.video === undefined ? {} : { video: event.video }),
	...(event.repeat === undefined ? {} : { repeats: true }),
	...(event.free === true ? { free: true } : {}),
	...(event.locked === undefined ? {} : { locked: event.locked }),
})

const expandEvent = (event: ScheduleEvent, lo: number, hi: number): ReadonlyArray<Occurrence> => {
	const allDay = event.allDay === true
	// an all-day event's days are the same dates in every zone: a day of slack each side, and views
	// pick the days they show by date
	const overlaps = (start: string, end: string) =>
		allDay ? epochDay(start) * DAY < hi + DAY && (epochDay(end) + 1) * DAY > lo - DAY : millis(start) < hi && millis(end) > lo
	if (event.repeat === undefined) {
		return overlaps(event.start, event.end) ? [{ id: event.id, ...base(event), start: event.start, end: event.end }] : []
	}
	const startMs = allDay ? epochDay(event.start) * DAY : millis(event.start)
	const length = allDay ? epochDay(event.end) - epochDay(event.start) : millis(event.end) - startMs
	if (Number.isNaN(startMs) || Number.isNaN(length)) return []
	const wall = allDay ? { date: event.start, time: "00:00" } : wallTime(startMs, event.timeZone)
	// the last day an occurrence can start and still reach the window, with a day either side for zones
	const last = allDay ? isoInstant(hi).slice(0, 10) : wallTime(hi + DAY, event.timeZone).date
	const skipped = new Set(event.skipped ?? [])
	const moved = new Map((event.moved ?? []).map((m) => [m.date, m]))
	const out: Array<Occurrence> = []
	for (const date of recurrenceDates(wall.date, event.repeat, last)) {
		if (skipped.has(date)) continue
		const id = occurrenceId(event.id, date)
		const shift = moved.get(date)
		if (shift !== undefined) {
			if (overlaps(shift.start, shift.end)) out.push({ id, ...base(event), date, start: shift.start, end: shift.end })
			continue
		}
		if (allDay) {
			const end = addDays(date, length)
			if (overlaps(date, end)) out.push({ id, ...base(event), date, start: date, end })
			continue
		}
		const at = zonedInstant(date, wall.time, event.timeZone).epochMillis
		if (at >= hi) continue
		if (at + length <= lo) continue
		out.push({ id, ...base(event), date, start: isoInstant(at), end: isoInstant(at + length) })
	}
	return out
}

// ── Saying a repeat ─────────────────────────────────────────────────────────────────────────────────

const weekdayName = (day: number, locale: string | undefined, width: "long" | "short") =>
	new Intl.DateTimeFormat(locale, { weekday: width, timeZone: "UTC" }).format(Date.UTC(2026, 10, 1 + day))

const list = (items: ReadonlyArray<string>, locale: string | undefined) => new Intl.ListFormat(locale, { style: "long", type: "conjunction" }).format(items)

/** The repeat in words: "Weekly on Monday and Wednesday", "Every 2 weeks on weekdays", "Monthly on day 15". */
export const describeRecurrence = (rule: Recurrence, start: IsoDate, locale?: string): string => {
	const interval = rule.interval ?? 1
	const plural = new Intl.PluralRules(locale)
	const every = (one: string, unit: string) => (interval === 1 ? one : `Every ${interval} ${plural.select(interval) === "one" ? unit : `${unit}s`}`)
	let text: string
	switch (rule.freq) {
		case "daily":
			text = every("Daily", "day")
			break
		case "weekly": {
			const days = [...new Set(rule.byDay !== undefined && rule.byDay.length > 0 ? rule.byDay : [weekdayOf(start)])].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7))
			const set = days.join(",")
			const on = set === "1,2,3,4,5" ? "weekdays" : set === "1,2,3,4,5,6,0" ? "every day" : list(days.map((d) => weekdayName(d, locale, days.length > 2 ? "short" : "long")), locale)
			text = `${every("Weekly", "week")} on ${on}`
			break
		}
		case "monthly":
			text = `${every("Monthly", "month")} on day ${partsOf(start)?.day ?? 1}`
			break
	}
	if (rule.until !== undefined) {
		text += `, until ${new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" }).format(epochDay(rule.until) * DAY)}`
	} else if (rule.count !== undefined) {
		text += rule.count === 1 ? ", once" : `, ${new Intl.NumberFormat(locale).format(rule.count)} times`
	}
	return text
}

// ── RRULE ───────────────────────────────────────────────────────────────────────────────────────────

const RRULE_DAYS = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"] as const

/**
 * The repeat as an RFC 5545 RRULE value: "FREQ=WEEKLY;BYDAY=MO,WE". `untilInstant` is the UNTIL to
 * write: an all-day event's is its last day ("20270131"), a timed event's the end of that day in its
 * zone, in UTC, as the RFC asks when DTSTART names a zone.
 */
export const toRRule = (rule: Recurrence, untilInstant?: string): string => {
	const parts = [`FREQ=${rule.freq.toUpperCase()}`]
	if ((rule.interval ?? 1) > 1) parts.push(`INTERVAL=${rule.interval}`)
	if (rule.freq === "weekly" && rule.byDay !== undefined && rule.byDay.length > 0) {
		parts.push(`BYDAY=${[...new Set(rule.byDay)].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map((d) => RRULE_DAYS[d]).join(",")}`)
	}
	if (rule.until !== undefined) parts.push(`UNTIL=${untilInstant ?? rule.until.replaceAll("-", "")}`)
	else if (rule.count !== undefined) parts.push(`COUNT=${rule.count}`)
	return parts.join(";")
}

/** The end of `until` in `zone`, as an RRULE's UTC UNTIL: "20270131T225959Z". */
export const untilInZone = (until: IsoDate, zone: string) => {
	const end = zonedInstant(addDays(until, 1), "00:00", zone).epochMillis - 1000
	return isoInstant(end).replaceAll(/[-:]/gu, "").replace(/\.\d+/u, "")
}

/**
 * An RRULE this model can hold, or null for one it can't (yearly, BYSETPOS, several month days):
 * `parseRRule("FREQ=WEEKLY;INTERVAL=2;BYDAY=TU,TH")`. A leading "RRULE:" is fine.
 */
export const parseRRule = (text: string): Recurrence | null => {
	const fields = new Map<string, string>()
	for (const part of text.trim().replace(/^RRULE:/iu, "").split(";")) {
		const [key, value] = part.split("=")
		if (key === undefined || value === undefined || key === "") return null
		fields.set(key.toUpperCase(), value.toUpperCase())
	}
	const freq = fields.get("FREQ")?.toLowerCase()
	if (freq !== "daily" && freq !== "weekly" && freq !== "monthly") return null
	for (const key of fields.keys()) if (!["FREQ", "INTERVAL", "BYDAY", "UNTIL", "COUNT", "WKST", "BYMONTHDAY"].includes(key)) return null
	const interval = fields.has("INTERVAL") ? Number(fields.get("INTERVAL")) : 1
	if (!Number.isInteger(interval) || interval < 1) return null
	const rule: { -readonly [K in keyof Recurrence]: Recurrence[K] } = { freq }
	if (interval > 1) rule.interval = interval
	const byDay = fields.get("BYDAY")
	if (byDay !== undefined) {
		if (freq !== "weekly") return null
		const days = byDay.split(",").map((d) => RRULE_DAYS.indexOf(d as (typeof RRULE_DAYS)[number]))
		if (days.some((d) => d < 0)) return null
		rule.byDay = days
	}
	// one month day is the start's own; anything more this model can't say
	if (fields.has("BYMONTHDAY") && (freq !== "monthly" || fields.get("BYMONTHDAY")!.includes(","))) return null
	const until = fields.get("UNTIL")
	if (until !== undefined) {
		const m = /^(\d{4})(\d{2})(\d{2})/u.exec(until)
		if (m === null) return null
		rule.until = `${m[1]}-${m[2]}-${m[3]}`
	}
	const count = fields.get("COUNT")
	if (count !== undefined) {
		const n = Number(count)
		if (!Number.isInteger(n) || n < 1) return null
		rule.count = n
	}
	return rule
}

/** Minutes an occurrence lasts. */
export const durationMinutes = (o: { readonly start: string; readonly end: string }) => Math.round((millis(o.end) - millis(o.start)) / MINUTE)

// ── Changing events ─────────────────────────────────────────────────────────────────────────────────

/**
 * The events with one occurrence given new times. A one-off event moves; one occurrence of a repeat
 * moves on its own, and moving it back to where the repeat puts it forgets the move.
 */
export const moveOccurrence = (events: ReadonlyArray<ScheduleEvent>, occurrence: string, start: string, end: string): ReadonlyArray<ScheduleEvent> => {
	const { event: id, date } = parseOccurrenceId(occurrence)
	return events.map((event) => {
		if (event.id !== (event.repeat === undefined ? occurrence : id)) return event
		if (event.repeat === undefined || date === null) return { ...event, start, end }
		const others = (event.moved ?? []).filter((m) => m.date !== date)
		const wall = wallTime(millis(event.start), event.timeZone)
		const natural = zonedInstant(date, wall.time, event.timeZone).epochMillis
		const home = millis(start) === natural && millis(end) - millis(start) === millis(event.end) - millis(event.start)
		return { ...event, moved: home ? others : [...others, { date, start, end }] }
	})
}

/** The events without one occurrence: a one-off event goes; a repeat skips that day. */
export const removeOccurrence = (events: ReadonlyArray<ScheduleEvent>, occurrence: string): ReadonlyArray<ScheduleEvent> => {
	const { event: id, date } = parseOccurrenceId(occurrence)
	return events.flatMap((event) => {
		if (event.repeat !== undefined && event.id === id && date !== null) return [{ ...event, skipped: [...(event.skipped ?? []), date] }]
		return event.id === occurrence ? [] : [event]
	})
}

/** The event an occurrence belongs to. */
export const eventOf = (events: ReadonlyArray<ScheduleEvent>, occurrence: string) => {
	const { event: id } = parseOccurrenceId(occurrence)
	return events.find((e) => e.id === occurrence) ?? events.find((e) => e.id === id)
}

/** An occurrence by its id, as `expandEvents` makes it, or undefined. */
export const findOccurrence = (events: ReadonlyArray<ScheduleEvent>, id: string): Occurrence | undefined => {
	const event = eventOf(events, id)
	if (event === undefined) return undefined
	const { date } = parseOccurrenceId(id)
	if (event.repeat === undefined || date === null) return expandEvents([event], "1970-01-02T00:00:00Z", "9999-01-01T00:00:00Z").find((o) => o.id === id)
	// a moved occurrence can sit a while from its day; a month either side finds it
	return expandEvents([event], `${addDays(date, -31)}T00:00:00Z`, `${addDays(date, 32)}T00:00:00Z`).find((o) => o.id === id)
}

// ── One, following or all ───────────────────────────────────────────────────────────────────────────

/** Which occurrences of a repeating event a change applies to, as calendars ask. */
export const SeriesScope = /* @__PURE__ */ Schema.Literals(["this", "following", "all"])
export type SeriesScope = typeof SeriesScope.Type

export const seriesScopeLabels: Readonly<Record<SeriesScope, string>> = {
	this: "This event",
	following: "This and following events",
	all: "All events",
}

const minuteOfDay = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5))
const firstDay = (series: ScheduleEvent) => (series.allDay === true ? series.start : wallTime(millis(series.start), series.timeZone).date)

const shiftDays = (rule: Recurrence, days: number): Recurrence =>
	rule.freq !== "weekly" || rule.byDay === undefined || days % 7 === 0 ? rule : { ...rule, byDay: rule.byDay.map((d) => (((d + days) % 7) + 7) % 7) }

/**
 * The series moved as one occurrence moved, on its own zone's clock: the same days and minutes
 * later, its weekdays kept in step ("every Monday" moved a day is "every Tuesday"), and the length
 * the occurrence now has.
 */
const shiftSeries = (series: ScheduleEvent, from: Occurrence, to: { readonly start: string; readonly end: string }): ScheduleEvent => {
	const repeat = (days: number) => (series.repeat === undefined ? {} : { repeat: shiftDays(series.repeat, days) })
	// days the series skipped or moved no longer line up once it moves to other days
	const exceptions = (days: number) => (days === 0 ? {} : { skipped: [], moved: [] })
	if (series.allDay === true) {
		const days = epochDay(to.start) - epochDay(from.start)
		const start = addDays(series.start, days)
		return { ...series, start, end: addDays(start, epochDay(to.end) - epochDay(to.start)), ...repeat(days), ...exceptions(days) }
	}
	const a = wallTime(millis(from.start), series.timeZone)
	const b = wallTime(millis(to.start), series.timeZone)
	const days = epochDay(b.date) - epochDay(a.date)
	const first = wallTime(millis(series.start), series.timeZone)
	const total = minuteOfDay(first.time) + minuteOfDay(b.time) - minuteOfDay(a.time)
	const date = addDays(first.date, days + Math.floor(total / 1440))
	const m = ((total % 1440) + 1440) % 1440
	const start = zonedInstant(date, `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`, series.timeZone).epochMillis
	return { ...series, start: isoInstant(start), end: isoInstant(start + millis(to.end) - millis(to.start)), ...repeat(days), ...exceptions(days) }
}

/** The series cut to end the day before `date`; null when nothing would be left of it. */
const endBefore = (series: ScheduleEvent, date: IsoDate): ScheduleEvent | null => {
	const rule = series.repeat
	if (rule === undefined) return null
	const open: Recurrence = { freq: rule.freq, ...(rule.interval === undefined ? {} : { interval: rule.interval }), ...(rule.byDay === undefined ? {} : { byDay: rule.byDay }) }
	const before = recurrenceDates(firstDay(series), open, addDays(date, -1)).length
	if (before === 0) return null
	return {
		...series,
		repeat: { ...open, ...(rule.count !== undefined ? { count: Math.min(rule.count, before) } : { until: addDays(date, -1) }) },
		skipped: (series.skipped ?? []).filter((d) => d < date),
		moved: (series.moved ?? []).filter((m) => m.date < date),
	}
}

/** The rest of a series from `date`, as a series of its own: a count carries on where it was. */
const restFrom = (series: ScheduleEvent, date: IsoDate, occurrence: Occurrence, newId: string): ScheduleEvent => {
	const rule = series.repeat!
	const used = recurrenceDates(firstDay(series), rule, addDays(date, -1)).length
	return {
		...series,
		id: newId,
		start: occurrence.start,
		end: occurrence.end,
		repeat: rule.count === undefined ? rule : { ...rule, count: Math.max(1, rule.count - used) },
		skipped: (series.skipped ?? []).filter((d) => d >= date),
		moved: (series.moved ?? []).filter((m) => m.date >= date),
	}
}

/**
 * The events after one occurrence gets new times (a drag, a resize, the keys) for `scope`: this one
 * alone moves on its own and stays in the series; this and following ends the series the day before
 * and carries on in a new one (`newId`) from the new time; all moves the whole series.
 */
export const moveInSeries = (events: ReadonlyArray<ScheduleEvent>, occurrence: Occurrence, scope: SeriesScope, start: string, end: string, newId: string): ReadonlyArray<ScheduleEvent> => {
	const series = eventOf(events, occurrence.id)
	if (series === undefined || series.repeat === undefined || occurrence.date === undefined || scope === "this") return moveOccurrence(events, occurrence.id, start, end)
	const cut = scope === "following" ? endBefore(series, occurrence.date) : null
	if (cut === null) return events.map((e) => (e.id === series.id ? shiftSeries(series, occurrence, { start, end }) : e))
	const rest = shiftSeries(restFrom(series, occurrence.date, occurrence, newId), occurrence, { start, end })
	return [...events.map((e) => (e.id === series.id ? cut : e)), rest]
}

/** The events after an occurrence is deleted for `scope`. */
export const removeInSeries = (events: ReadonlyArray<ScheduleEvent>, occurrence: Occurrence, scope: SeriesScope): ReadonlyArray<ScheduleEvent> => {
	const series = eventOf(events, occurrence.id)
	if (series === undefined || series.repeat === undefined || occurrence.date === undefined) return events.filter((e) => e.id !== occurrence.id)
	if (scope === "this") return removeOccurrence(events, occurrence.id)
	const cut = scope === "following" ? endBefore(series, occurrence.date) : null
	return cut === null ? events.filter((e) => e.id !== series.id) : events.map((e) => (e.id === series.id ? cut : e))
}

/**
 * The events after the editor saves `next` (the whole event, with this occurrence's times) for
 * `scope`: this one becomes an event of its own and the series skips its day; this and following
 * starts a new series from it; all changes the series, moved by as much as this occurrence was.
 */
export const saveInSeries = (events: ReadonlyArray<ScheduleEvent>, occurrence: Occurrence, scope: SeriesScope, next: ScheduleEvent, newId: string): ReadonlyArray<ScheduleEvent> => {
	const series = eventOf(events, occurrence.id)
	if (series === undefined || series.repeat === undefined || occurrence.date === undefined) return events.map((e) => (e.id === next.id ? next : e))
	const { repeat: nextRepeat, skipped: _skipped, moved: _moved, ...fields } = next
	if (scope === "this") return [...removeOccurrence(events, occurrence.id), { ...fields, id: newId }]
	const cut = scope === "following" ? endBefore(series, occurrence.date) : null
	if (cut !== null) return [...events.map((e) => (e.id === series.id ? cut : e)), { ...fields, id: newId, ...(nextRepeat === undefined ? {} : { repeat: nextRepeat }) }]
	const moved = shiftSeries(series, occurrence, { start: next.start, end: next.end })
	// a repeat the editor changed wins; otherwise the series keeps its own, moved with it
	const repeat = JSON.stringify(nextRepeat) === JSON.stringify(series.repeat) ? moved.repeat : nextRepeat
	const saved: ScheduleEvent = {
		...fields,
		id: series.id,
		start: moved.start,
		end: moved.end,
		...(repeat === undefined ? {} : { repeat }),
		...(moved.skipped === undefined ? {} : { skipped: moved.skipped }),
		...(moved.moved === undefined ? {} : { moved: moved.moved }),
	}
	return events.map((e) => (e.id === series.id ? saved : e))
}

/** The anchor the open event's block names (TimeGrid, Agenda) and EventPopover points at. */
export const eventAnchor = "event-popover"
