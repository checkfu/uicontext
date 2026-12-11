import { Schema } from "effect"
import { addDays, formatTimeOfDay, IsoDate, isoInstant, timeOfMinutes, TimeZoneId, wallTime, weekdayOf, zonedInstant, zoneOffset } from "../dates/DateMath.ts"
import { millis } from "./Events.ts"

// When someone can be booked, and the times a booking page offers. Hours are clock minutes in the
// host's zone, per weekday, with any number of ranges a day ("9:00–12:00, 13:00–17:00"); a date
// override replaces one day's hours (or clears them, for a day off). A slot is offered when it fits
// inside the hours, starts after the minimum notice, and keeps the buffers clear of anything busy.
// The math works on instants, so a clock change on either side moves the slots as it should: a 9:00
// in New York is 13:00 in London one week and 14:00 the next.

/** Minutes after midnight: 0 to 1440, where 1440 is the end of the day. */
export const DayMinute = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 1440 })).annotate({ description: "Minutes after midnight, 0 to 1440" })

export const HoursRange = /* @__PURE__ */ Schema.Struct({ start: DayMinute, end: DayMinute }).annotate({ description: "One stretch of a day's hours" })
export type HoursRange = typeof HoursRange.Type

export const DateOverride = /* @__PURE__ */ Schema.Struct({
	date: IsoDate,
	/** that day's hours instead of the weekday's; none for a day off */
	ranges: Schema.Array(HoursRange),
})
export type DateOverride = typeof DateOverride.Type

export const Availability = /* @__PURE__ */ Schema.Struct({
	/** the zone the hours are in */
	timeZone: TimeZoneId,
	/** seven days of hours, Sunday first */
	weekly: Schema.Array(Schema.Array(HoursRange)),
	overrides: Schema.Array(DateOverride),
	/** minutes kept free before and after each booking */
	bufferBefore: Schema.Int,
	bufferAfter: Schema.Int,
	/** the soonest a booking can start, in minutes from now */
	minimumNotice: Schema.Int,
	/** how far ahead people can book, in days; no limit when left out */
	horizonDays: Schema.optional(Schema.Int),
})
export type Availability = typeof Availability.Type

/** A stretch of time, in milliseconds since 1970. */
export interface Interval {
	readonly start: number
	readonly end: number
}

/** A time a booking page offers: two ISO instants. */
export const Slot = /* @__PURE__ */ Schema.Struct({ start: Schema.String, end: Schema.String })
export type Slot = typeof Slot.Type

const MINUTE = 60_000
const DAY = 86_400_000

/** Overlapping and touching stretches joined, in order. */
export const mergeIntervals = (intervals: ReadonlyArray<Interval>): ReadonlyArray<Interval> => {
	const sorted = intervals.filter((i) => i.end > i.start).sort((a, b) => a.start - b.start)
	const out: Array<Interval> = []
	for (const interval of sorted) {
		const last = out.at(-1)
		if (last !== undefined && interval.start <= last.end) out[out.length - 1] = { start: last.start, end: Math.max(last.end, interval.end) }
		else out.push(interval)
	}
	return out
}

/** `from` with every stretch of `remove` taken out. */
export const subtractIntervals = (from: ReadonlyArray<Interval>, remove: ReadonlyArray<Interval>): ReadonlyArray<Interval> => {
	const cuts = mergeIntervals(remove)
	const out: Array<Interval> = []
	for (const interval of mergeIntervals(from)) {
		let start = interval.start
		for (const cut of cuts) {
			if (cut.end <= start || cut.start >= interval.end) continue
			if (cut.start > start) out.push({ start, end: cut.start })
			start = Math.max(start, cut.end)
		}
		if (start < interval.end) out.push({ start, end: interval.end })
	}
	return out
}

/** The stretches both lists share. */
export const intersectIntervals = (a: ReadonlyArray<Interval>, b: ReadonlyArray<Interval>): ReadonlyArray<Interval> => {
	const x = mergeIntervals(a)
	const y = mergeIntervals(b)
	const out: Array<Interval> = []
	let i = 0
	let j = 0
	while (i < x.length && j < y.length) {
		const start = Math.max(x[i]!.start, y[j]!.start)
		const end = Math.min(x[i]!.end, y[j]!.end)
		if (start < end) out.push({ start, end })
		if (x[i]!.end < y[j]!.end) i++
		else j++
	}
	return out
}

/** A day's hours: its override's, or its weekday's. */
export const hoursOn = (availability: Availability, date: IsoDate): ReadonlyArray<HoursRange> =>
	availability.overrides.find((o) => o.date === date)?.ranges ?? availability.weekly[weekdayOf(date)] ?? []

/** The instant `minute` past midnight on `date` in `zone`; 1440 is the next midnight. */
const at = (date: IsoDate, minute: number, zone: TimeZoneId) =>
	minute >= 1440 ? zonedInstant(addDays(date, 1), "00:00", zone).epochMillis : zonedInstant(date, timeOfMinutes(minute), zone).epochMillis

/** The hours as stretches of time between two instants. */
export const availableIntervals = (availability: Availability, from: number, to: number): ReadonlyArray<Interval> => {
	const zone = availability.timeZone
	const out: Array<Interval> = []
	// a day either side: the host's day can start before the window's in another zone
	for (let date = wallTime(from - DAY, zone).date, last = wallTime(to + DAY, zone).date; date <= last; date = addDays(date, 1)) {
		for (const range of hoursOn(availability, date)) {
			if (range.end <= range.start) continue
			out.push({ start: Math.max(from, at(date, range.start, zone)), end: Math.min(to, at(date, range.end, zone)) })
		}
	}
	return mergeIntervals(out)
}

export interface SlotQuery {
	readonly availability: Availability
	/** minutes the meeting lasts */
	readonly duration: number
	/** minutes between offered starts; the duration by default, at most 60 */
	readonly step?: number | undefined
	/** what's already on the host's calendar: ISO instants */
	readonly busy: ReadonlyArray<{ readonly start: string; readonly end: string }>
	/** the current instant, ISO */
	readonly now: string
	/** the visitor's first and last day, in `zone` */
	readonly from: IsoDate
	readonly to: IsoDate
	/** the visitor's zone, which `from` and `to` are in */
	readonly zone: TimeZoneId
}

/** Rounds an instant up to the next start on the host's clock: :00, :15, :30 for a 15-minute step. */
const alignUp = (ms: number, step: number, zone: TimeZoneId) => {
	const offset = zoneOffset(zone, ms) * MINUTE
	const size = step * MINUTE
	return Math.ceil((ms + offset) / size) * size - offset
}

/** The starts a booking page offers between two days in the visitor's zone, in order. */
export const computeSlots = (query: SlotQuery): ReadonlyArray<Slot> => {
	const { availability, duration } = query
	if (duration <= 0) return []
	const step = Math.max(5, query.step ?? Math.min(60, duration))
	const from = zonedInstant(query.from, "00:00", query.zone).epochMillis
	const now = millis(query.now)
	const horizon = availability.horizonDays === undefined ? Number.POSITIVE_INFINITY : now + availability.horizonDays * DAY
	const to = Math.min(zonedInstant(addDays(query.to, 1), "00:00", query.zone).epochMillis, horizon)
	const earliest = now + availability.minimumNotice * MINUTE
	// a booking needs its buffers clear: grow each busy stretch by the buffer on its far side
	const blocked = query.busy.map((b) => ({ start: millis(b.start) - availability.bufferAfter * MINUTE, end: millis(b.end) + availability.bufferBefore * MINUTE }))
	const free = subtractIntervals(availableIntervals(availability, from, to), blocked)
	return slotsIn(free, duration, step, Math.max(from, earliest), availability.timeZone)
}

/** Every start at `step` that fits `duration` inside the stretches, from `earliest`. */
const slotsIn = (free: ReadonlyArray<Interval>, duration: number, step: number, earliest: number, zone: TimeZoneId): ReadonlyArray<Slot> => {
	const out: Array<Slot> = []
	for (const interval of free) {
		for (let start = alignUp(Math.max(interval.start, earliest), step, zone); start + duration * MINUTE <= interval.end; start += step * MINUTE) {
			out.push({ start: isoInstant(start), end: isoInstant(start + duration * MINUTE) })
		}
	}
	return out
}

/** The slots by the visitor's day: "2026-12-07" → the slots that start that day in `zone`. */
export const slotsByDay = (slots: ReadonlyArray<Slot>, zone: TimeZoneId): ReadonlyMap<IsoDate, ReadonlyArray<Slot>> => {
	const days = new Map<IsoDate, Array<Slot>>()
	for (const slot of slots) {
		const day = wallTime(millis(slot.start), zone).date
		days.set(day, [...(days.get(day) ?? []), slot])
	}
	return days
}

export interface PersonTimes {
	readonly availability: Availability
	readonly busy: ReadonlyArray<{ readonly start: string; readonly end: string }>
}

/**
 * Times everyone is free for `duration` minutes between two days in `zone`: inside each person's
 * hours and clear of their busy time. Starts fall every `step` minutes on the clock of `zone`.
 */
export const commonFreeTimes = (
	people: ReadonlyArray<PersonTimes>,
	options: { readonly duration: number; readonly step?: number; readonly from: IsoDate; readonly to: IsoDate; readonly zone: TimeZoneId; readonly now: string },
): ReadonlyArray<Slot> => {
	if (people.length === 0 || options.duration <= 0) return []
	const from = zonedInstant(options.from, "00:00", options.zone).epochMillis
	const to = zonedInstant(addDays(options.to, 1), "00:00", options.zone).epochMillis
	let shared: ReadonlyArray<Interval> = [{ start: from, end: to }]
	for (const person of people) {
		const free = subtractIntervals(availableIntervals(person.availability, from, to), person.busy.map((b) => ({ start: millis(b.start), end: millis(b.end) })))
		shared = intersectIntervals(shared, free)
		if (shared.length === 0) return []
	}
	return slotsIn(shared, options.duration, options.step ?? 30, Math.max(from, millis(options.now)), options.zone)
}

/** "9:00 AM – 5:00 PM": a range of clock minutes as the reader writes times. */
export const formatHoursRange = (range: HoursRange, locale?: string, hour12?: boolean) =>
	`${formatMinute(range.start, locale, hour12)} – ${formatMinute(range.end, locale, hour12)}`

/** A clock minute as the reader writes it; 1440 is the next midnight. */
export const formatMinute = (minute: number, locale?: string, hour12?: boolean) => formatTimeOfDay(timeOfMinutes(minute % 1440), locale, hour12)

/** What's wrong with a day's ranges, or null: an end before its start, or two that overlap. */
export const rangesProblem = (ranges: ReadonlyArray<HoursRange>): string | null => {
	if (ranges.some((r) => r.end <= r.start)) return "End after the start."
	const sorted = [...ranges].sort((a, b) => a.start - b.start)
	for (let i = 1; i < sorted.length; i++) if (sorted[i]!.start < sorted[i - 1]!.end) return "These hours overlap."
	return null
}

/** Weekdays 9 to 5 in `zone`, no buffers, four hours' notice: a sensible start. */
export const defaultAvailability = (zone: TimeZoneId): Availability => ({
	timeZone: zone,
	weekly: [[], [{ start: 540, end: 1020 }], [{ start: 540, end: 1020 }], [{ start: 540, end: 1020 }], [{ start: 540, end: 1020 }], [{ start: 540, end: 1020 }], []],
	overrides: [],
	bufferBefore: 0,
	bufferAfter: 0,
	minimumNotice: 240,
	horizonDays: 60,
})
