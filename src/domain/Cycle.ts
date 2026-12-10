import { Schema } from "effect"

// Cycles: a team's planned stretches of work, one after another, each with a start and an end day.
// The kit's cycle pieces (src/Cycles.ts and src/native/Cycles.ts) draw them; the app adds up its own
// records into each cycle's totals, since only it knows what's done.
//
//   const entry: CycleEntry = { id: "c14", number: 14, start: "2026-12-07", end: "2026-12-18", capacity: 30,
//     totals: { scope: 24, started: 6, completed: 9 } }

export const CyclePlan = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	number: Schema.Number,
	/** what the team calls it, when not just its number: "Holiday freeze" */
	name: Schema.optional(Schema.String),
	/** ISO days, both counted */
	start: Schema.String,
	end: Schema.String,
	/** how much the team expects to finish in it, in the same unit as the totals */
	capacity: Schema.optional(Schema.Number),
})
export type CyclePlan = typeof CyclePlan.Type

/** What's in a cycle: everything planned in, what's under way (not done) and what's done. */
export const CycleTotals = /* @__PURE__ */ Schema.Struct({
	scope: Schema.Number,
	started: Schema.Number,
	completed: Schema.Number,
})
export type CycleTotals = typeof CycleTotals.Type

export interface CycleEntry extends CyclePlan {
	readonly totals: CycleTotals
}

export type CycleState = "current" | "upcoming" | "completed"

/** Where a cycle sits against today (an ISO day or time). */
export const cycleState = (cycle: Pick<CyclePlan, "start" | "end">, now: string): CycleState => {
	const today = now.slice(0, 10)
	return today < cycle.start ? "upcoming" : today > cycle.end ? "completed" : "current"
}

/** `part` of `whole`, from 0 to 1; 0 when there's nothing. */
export const shareOf = (part: number, whole: number) => (whole > 0 ? Math.max(0, part / whole) : 0)

/** "45%" */
export const percentOf = (part: number, whole: number) => `${Math.round(shareOf(part, whole) * 100)}%`

const msOf = (iso: string) => Date.parse(`${iso.slice(0, 10)}T00:00:00Z`)

/** Whole days from `from` to `to`; below zero when `to` is earlier. */
export const daysBetween = (from: string, to: string) => Math.round((msOf(to) - msOf(from)) / 86_400_000)

/**
 * The cycles newest first, as a timeline reads down from the future: upcoming, then the current one,
 * then what's done. Ties keep the higher number first.
 */
export const timelineOrder = <C extends Pick<CyclePlan, "start" | "number">>(cycles: ReadonlyArray<C>): ReadonlyArray<C> =>
	[...cycles].sort((a, b) => (a.start === b.start ? b.number - a.number : a.start < b.start ? 1 : -1))

/** One row of a cycle's breakdown: a person, a label, a priority, with how much of theirs is done. */
export interface CycleBreakdownRow {
	readonly id: string
	readonly label: string
	/** a short mark before the label: initials, an emoji, a color dot's character */
	readonly mark?: string | undefined
	/** a color for the mark, such as a label's */
	readonly color?: string | undefined
	readonly done: number
	readonly total: number
}

/** A way to split a cycle: by person, by label. Rows come in the caller's order. */
export interface CycleBreakdown {
	readonly id: string
	readonly label: string
	readonly rows: ReadonlyArray<CycleBreakdownRow>
}

// --- the schedule: how long a cycle runs, the rest after it, and how many are planned ahead -------

/** A team's rhythm: cycles `weeks` long from `start`, `cooldown` weeks off after each, `ahead` kept planned. */
export const CycleSchedule = /* @__PURE__ */ Schema.Struct({
	/** 1 to 8 */
	weeks: Schema.Number,
	/** weeks off between cycles, 0 for none */
	cooldown: Schema.Number,
	/** the ISO day the first cycle starts; later ones start on the same weekday */
	start: Schema.String,
	/** how many upcoming cycles stay planned */
	ahead: Schema.Number,
})
export type CycleSchedule = typeof CycleSchedule.Type

/** The choices a schedule's settings offer. */
export const cycleWeeks = [1, 2, 3, 4, 5, 6, 7, 8] as const
export const cooldownWeeks = [0, 1, 2, 3] as const
export const cyclesAhead = [1, 2, 3, 4, 6, 8, 12] as const

const addDays = (iso: string, n: number) => new Date(msOf(iso) + n * 86_400_000).toISOString().slice(0, 10)

/** The `n`th cycle of the schedule, from 0: its first and last day. */
export const cycleSpan = (schedule: CycleSchedule, n: number): { readonly start: string; readonly end: string } => {
	const start = addDays(schedule.start, n * 7 * (schedule.weeks + schedule.cooldown))
	return { start, end: addDays(start, schedule.weeks * 7 - 1) }
}

/**
 * Where today sits in the schedule: the cycle running (null in a cooldown or before the first) and
 * the next to start.
 */
export const scheduleAt = (schedule: CycleSchedule, now: string) => {
	const today = now.slice(0, 10)
	const stride = 7 * (schedule.weeks + schedule.cooldown)
	const n = today < schedule.start ? -1 : Math.floor(daysBetween(schedule.start, today) / stride)
	const span = n < 0 ? null : cycleSpan(schedule, n)
	return { current: span !== null && today <= span.end ? span : null, next: cycleSpan(schedule, n + 1) }
}

/** The cycles to keep planned: the running one, if any, then `ahead` more. */
export const plannedCycles = (schedule: CycleSchedule, now: string) => {
	const { current, next } = scheduleAt(schedule, now)
	const first = Math.round(daysBetween(schedule.start, next.start) / (7 * (schedule.weeks + schedule.cooldown)))
	return [...(current === null ? [] : [current]), ...Array.from({ length: Math.max(0, schedule.ahead) }, (_, i) => cycleSpan(schedule, first + i))]
}
