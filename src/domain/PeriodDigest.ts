import { addDays, type DateRange, epochDay, type IsoDate, minDate, startOfWeek } from "../dates/DateMath.ts"

// Period digest: a team's week (or any run of days) written up from its records: what shipped, what's
// in flight, what needs attention and what was filed. The app maps its records (orders, issues,
// tickets) to `DigestRecord`s and `digestOf` sorts them into the sections; a view shows them, and a
// backend can hand the same sections to a model to write a summary over them. Days are UTC.

/** Where a record stands: not started, being worked on, done, or dropped. */
export type DigestState = "open" | "started" | "done" | "dropped"

export interface DigestRecord {
	readonly id: string
	readonly title: string
	readonly state: DigestState
	/** when it was filed, ISO */
	readonly createdAt?: string | undefined
	/** when work on it began, ISO */
	readonly startedAt?: string | undefined
	/** when it was done, ISO */
	readonly doneAt?: string | undefined
	/** urgent enough to call out while it's open */
	readonly urgent?: boolean | undefined
	/** its page, so the title opens it */
	readonly href?: string | undefined
	/** a short line after the title: its key, its owner */
	readonly meta?: string | undefined
}

/** Why a record needs attention: it's urgent, or it started long ago and isn't done. */
export type AttentionReason = "urgent" | "stuck"

export interface PeriodDigest<R extends DigestRecord = DigestRecord> {
	readonly period: DateRange
	/** done in the period, newest first */
	readonly shipped: ReadonlyArray<R>
	/** started in the period and still going, newest first */
	readonly inFlight: ReadonlyArray<R>
	/** open and urgent, then stuck (oldest start first); each record once */
	readonly attention: ReadonlyArray<{ readonly record: R; readonly reason: AttentionReason; readonly days?: number | undefined }>
	/** filed in the period, newest first */
	readonly filed: ReadonlyArray<R>
	/** how many are open or started */
	readonly open: number
	/** the period hasn't ended yet */
	readonly going: boolean
}

const dayOf = (iso: string | undefined): IsoDate | null => (iso === undefined || iso.length < 10 ? null : iso.slice(0, 10))
const within = (iso: string | undefined, period: DateRange) => {
	const day = dayOf(iso)
	return day !== null && day >= period.start && day <= period.end
}
const newest = (key: "doneAt" | "startedAt" | "createdAt") => (a: DigestRecord, b: DigestRecord) => (b[key] ?? "").localeCompare(a[key] ?? "")

/** The week holding a moment, from its first day (Monday unless `firstDay` says otherwise: 0 is Sunday). */
export const weekOf = (iso: string, firstDay = 1): DateRange => {
	const start = startOfWeek(iso.slice(0, 10), firstDay)
	return { start, end: addDays(start, 6) }
}

/** The period `n` lengths later (or earlier, for a negative `n`). */
export const shiftPeriod = (period: DateRange, n: number): DateRange => {
	const length = epochDay(period.end) - epochDay(period.start) + 1
	return { start: addDays(period.start, n * length), end: addDays(period.end, n * length) }
}

/** The period holds `now` or lies after it: there's no later one to go to yet. */
export const isLatest = (period: DateRange, now: string) => period.end >= now.slice(0, 10)

/**
 * A period's records sorted into what shipped, what's in flight, what needs attention and what was
 * filed. A record started `staleDays` (7 by default) before the period ended, or before now, and
 * still not done is stuck.
 */
export const digestOf = <R extends DigestRecord>(records: ReadonlyArray<R>, period: DateRange, now: string, options: { readonly staleDays?: number } = {}): PeriodDigest<R> => {
	const staleDays = options.staleDays ?? 7
	const until = epochDay(minDate(period.end, now.slice(0, 10)))
	const live = records.filter((r) => r.state === "open" || r.state === "started")
	const urgent = live.filter((r) => r.urgent === true)
	const stuck = live
		.filter((r) => r.state === "started" && r.urgent !== true && dayOf(r.startedAt) !== null)
		.map((record) => ({ record, days: until - epochDay(dayOf(record.startedAt)!) }))
		.filter((s) => s.days >= staleDays)
		.sort((a, b) => b.days - a.days)
	return {
		period,
		shipped: records.filter((r) => r.state === "done" && within(r.doneAt, period)).sort(newest("doneAt")),
		inFlight: records.filter((r) => r.state === "started" && within(r.startedAt, period)).sort(newest("startedAt")),
		attention: [
			...urgent.map((record) => ({ record, reason: "urgent" as const })),
			...stuck.map(({ record, days }) => ({ record, reason: "stuck" as const, days })),
		],
		filed: records.filter((r) => within(r.createdAt, period)).sort(newest("createdAt")),
		open: live.length,
		going: now.slice(0, 10) <= period.end,
	}
}
