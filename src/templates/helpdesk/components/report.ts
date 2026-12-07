import type { ChartSeries } from "../../../charts/Data.ts"
import { addDays, type DateRange, daysBetween, epochDay, fromEpochDay } from "../../../dates/DateMath.ts"
import { ChannelId, channelLabels, type SlaPolicy, type TicketFact } from "../domain/Helpdesk.ts"
import { localDate } from "./format.ts"

// The support report, counted from one list of ticket facts, for the browser's page and the phone's
// screen alike: how fast customers hear back and get an answer, how they rate it, where tickets come
// from, and whether the backlog grows, over a period and the one before it.

const median = (values: ReadonlyArray<number>) => {
	if (values.length === 0) return null
	const sorted = [...values].sort((a, b) => a - b)
	const mid = Math.floor(sorted.length / 2)
	return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2
}
const within = (iso: string | null, range: DateRange) => iso !== null && localDate(iso) >= range.start && localDate(iso) <= range.end
const previous = (range: DateRange): DateRange => {
	const days = daysBetween(range)
	return { start: addDays(range.start, -days), end: addDays(range.start, -1) }
}
const minutesToSolve = (f: TicketFact) => (Date.parse(f.solvedAt!) - Date.parse(f.createdAt)) / 60_000

/** The numbers every card reads, for one period. */
const summarize = (facts: ReadonlyArray<TicketFact>, range: DateRange) => {
	const created = facts.filter((f) => within(f.createdAt, range))
	const solved = facts.filter((f) => within(f.solvedAt, range))
	const rated = solved.filter((f) => f.rating !== null)
	return {
		created,
		solved,
		firstReply: median(created.flatMap((f) => (f.firstReply === null ? [] : [f.firstReply]))),
		resolution: median(solved.map(minutesToSolve)),
		csat: rated.length === 0 ? null : rated.filter((f) => f.rating === "good").length / rated.length,
		rated: rated.length,
	}
}

/** The change from `before` to `now` as a fraction; none without both, or from zero. */
export const changeOf = (now: number | null, before: number | null) => (now === null || before === null || before === 0 ? undefined : (now - before) / before)

/** The last 30 days, today included: the report's period until one is picked. */
export const defaultRange = (today: string): DateRange => ({ start: addDays(today, -29), end: today })

/** The channels' palette slots, in `ChannelId` order. */
const channelColors = [1, 2, 4] as const

export const hours = { style: "unit", unit: "hour", digits: 1 } as const

/** Everything the report shows for `range`; a long period counts by week. */
export const reportOf = (facts: ReadonlyArray<TicketFact>, range: DateRange, slas: ReadonlyArray<SlaPolicy>) => {
	const now = summarize(facts, range)
	const before = summarize(facts, previous(range))
	const step = Math.max(1, daysBetween(range)) > 45 ? 7 : 1
	const buckets: Array<{ readonly start: string; readonly end: string }> = []
	for (let d = epochDay(range.start); d <= epochDay(range.end); d += step) buckets.push({ start: fromEpochDay(d), end: fromEpochDay(Math.min(epochDay(range.end), d + step - 1)) })
	const x = (b: { readonly start: string }) => Date.parse(`${b.start}T12:00:00Z`)
	const inBucket = (iso: string | null, b: { readonly start: string; readonly end: string }) => iso !== null && localDate(iso) >= b.start && localDate(iso) <= b.end
	const volume: ReadonlyArray<ChartSeries> = ChannelId.literals.map((c, i) => ({
		id: c, label: channelLabels[c], color: channelColors[i]!,
		points: buckets.map((b) => ({ x: x(b), y: now.created.filter((f) => f.channel === c && inBucket(f.createdAt, b)).length })),
	}))
	const mix = ChannelId.literals.map((c, i) => ({ id: c, label: channelLabels[c], color: channelColors[i]!, value: now.created.filter((f) => f.channel === c).length }))
	const replyTimes: ReadonlyArray<ChartSeries> = [
		{ id: "first", label: "First reply, median", color: 1, format: hours,
			points: buckets.map((b) => { const m = median(now.created.filter((f) => inBucket(f.createdAt, b) && f.firstReply !== null).map((f) => f.firstReply!)); return { x: x(b), y: m === null ? null : m / 60 } }) },
		{ id: "resolution", label: "Resolution, median", color: 3, format: hours,
			points: buckets.map((b) => { const m = median(now.solved.filter((f) => inBucket(f.solvedAt, b)).map(minutesToSolve)); return { x: x(b), y: m === null ? null : m / 60 } }) },
	]
	const csat: ReadonlyArray<ChartSeries> = [{ id: "csat", label: "Rated good", color: 3, points: buckets.map((b) => {
		const rated = now.solved.filter((f) => inBucket(f.solvedAt, b) && f.rating !== null)
		return { x: x(b), y: rated.length === 0 ? null : rated.filter((f) => f.rating === "good").length / rated.length }
	}) }]
	const backlog: ReadonlyArray<ChartSeries> = [{ id: "backlog", label: "Open at day’s end", color: 5, points: buckets.map((b) => {
		const end = Date.parse(`${b.end}T23:59:59Z`)
		return { x: x(b), y: facts.filter((f) => Date.parse(f.createdAt) <= end && (f.solvedAt === null || Date.parse(f.solvedAt) > end)).length }
	}) }]
	// each ticket's priority isn't in its facts, so first replies are held to the normal target
	const target = slas.find((p) => p.priority === "normal")?.firstReply ?? null
	const answered = now.created.filter((f) => f.firstReply !== null)
	const inTarget = target === null || answered.length === 0 ? null : answered.filter((f) => f.firstReply! <= target).length / answered.length
	return {
		now, before, step, volume, mix, replyTimes, csat, backlog, target, inTarget,
		/** tickets in per bucket, every channel together */
		intake: buckets.map((_, i) => volume.reduce((s, v) => s + (v.points[i]?.y ?? 0), 0)),
		x: { kind: "time" as const, unit: step === 7 ? "week" as const : "day" as const },
	}
}
export type Report = ReturnType<typeof reportOf>
