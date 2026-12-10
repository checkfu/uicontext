import { addDays, type IsoDate } from "../dates/DateMath.ts"

// Team pace: how a team's work moves, read from its records. What it closed week by week, how long
// work takes from started to done, and what's open on each person. The app maps its records (issues,
// tickets, orders) to `PaceRecord`s; `paceOf` adds them up and a view shows the numbers. Weeks are
// the 7 days ending today, and the 7 days before each. Days are UTC.

const DAY = 86_400_000

/** Where a record stands: not started, being worked on, done, or dropped. */
export type PaceState = "open" | "started" | "done" | "dropped"

export interface PaceRecord {
	readonly id: string
	readonly state: PaceState
	/** its size, such as points; 1 when left out, so the numbers count records */
	readonly size?: number | undefined
	/** who holds it; left out for no one */
	readonly owner?: { readonly id: string; readonly name: string } | undefined
	/** when work on it began, ISO */
	readonly startedAt?: string | undefined
	/** when it was done, ISO */
	readonly doneAt?: string | undefined
}

export interface PaceWeek {
	readonly start: IsoDate
	readonly end: IsoDate
	/** size closed in it */
	readonly size: number
	/** records closed in it */
	readonly count: number
}

/** How long closed work took from started to done, in four spans. */
export type PaceSpan = "day" | "days" | "week" | "longer"

export interface PaceLoad {
	/** the owner's id, or null for work no one holds */
	readonly id: string | null
	readonly name: string | null
	/** open size on them */
	readonly size: number
	readonly count: number
	/** how many of those are started */
	readonly started: number
}

export interface TeamPace {
	/** oldest first; the last one ends today */
	readonly weeks: ReadonlyArray<PaceWeek>
	/** median days from started to done over the weeks shown; null when nothing closed */
	readonly cycleTime: number | null
	/** the same median over as many weeks before, to compare against */
	readonly cycleTimeBefore: number | null
	/** closed records in each span, in span order */
	readonly spans: ReadonlyArray<{ readonly span: PaceSpan; readonly count: number }>
	/** open work per owner, largest first, no one's work among them */
	readonly workload: ReadonlyArray<PaceLoad>
	/** records open or started */
	readonly open: number
}

const SPANS: ReadonlyArray<readonly [PaceSpan, number]> = [["day", 1], ["days", 3], ["week", 7], ["longer", Infinity]]

export const medianOf = (values: ReadonlyArray<number>): number | null => {
	if (values.length === 0) return null
	const sorted = [...values].sort((a, b) => a - b)
	const mid = Math.floor(sorted.length / 2)
	return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2
}

/** Days from started to done, to a tenth; null when it skipped a step. */
export const daysToDone = (record: Pick<PaceRecord, "startedAt" | "doneAt">): number | null => {
	const { startedAt, doneAt } = record
	if (startedAt === undefined || doneAt === undefined) return null
	const days = (Date.parse(doneAt) - Date.parse(startedAt)) / DAY
	return Number.isNaN(days) ? null : Math.max(0, Math.round(days * 10) / 10)
}

/** The span a number of days falls in. */
export const spanOf = (days: number): PaceSpan => SPANS.find(([, below]) => days < below)![0]

const isOpen = (r: PaceRecord) => r.state === "open" || r.state === "started"
const sizeOf = (r: PaceRecord) => r.size ?? 1

/** A team's pace at `now` over the last `weeks` weeks (6 by default). */
export const paceOf = (records: ReadonlyArray<PaceRecord>, now: string, options: { readonly weeks?: number } = {}): TeamPace => {
	const count = Math.max(1, Math.floor(options.weeks ?? 6))
	const today = now.slice(0, 10)
	const first = addDays(today, -7 * count + 1)
	const doneDay = (r: PaceRecord) => (r.state === "done" && r.doneAt !== undefined ? r.doneAt.slice(0, 10) : null)
	const closedBetween = (from: IsoDate, to: IsoDate) => records.filter((r) => {
		const at = doneDay(r)
		return at !== null && at >= from && at < to
	})
	const weeks = Array.from({ length: count }, (_, n): PaceWeek => {
		const start = addDays(first, n * 7)
		const closed = closedBetween(start, addDays(start, 7))
		return { start, end: addDays(start, 6), size: closed.reduce((s, r) => s + sizeOf(r), 0), count: closed.length }
	})
	const times = (from: IsoDate, to: IsoDate) => closedBetween(from, to).flatMap((r) => {
		const days = daysToDone(r)
		return days === null ? [] : [days]
	})
	const recent = times(first, addDays(today, 1))
	const open = records.filter(isOpen)
	const loads = new Map<string | null, PaceLoad>()
	for (const r of open) {
		const id = r.owner?.id ?? null
		const was = loads.get(id) ?? { id, name: r.owner?.name ?? null, size: 0, count: 0, started: 0 }
		loads.set(id, { ...was, size: was.size + sizeOf(r), count: was.count + 1, started: was.started + (r.state === "started" ? 1 : 0) })
	}
	return {
		weeks,
		cycleTime: medianOf(recent),
		cycleTimeBefore: medianOf(times(addDays(first, -7 * count), first)),
		spans: SPANS.map(([span]) => ({ span, count: recent.filter((d) => spanOf(d) === span).length })),
		workload: [...loads.values()].sort((a, b) => b.size - a.size || (a.name ?? "￿").localeCompare(b.name ?? "￿")),
		open: open.length,
	}
}
