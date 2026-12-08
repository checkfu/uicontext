import type { Item } from "../../../domain/Record.ts"
import { issueValues } from "./IssueValues.ts"
import { addDays, type Cycle, cycleState, isClosed, isDone, personName, points, shortDate, statusCategory, type Workspace } from "./Workspace.ts"

// A team's numbers, as the insights page and screen show them: what it closed week by week, how
// long work takes from started to done, what's open on each person, and the current cycle's burn-up.
// Weeks are the 7 days ending today, and the 7 days before each.

const DAY = 86_400_000
const WEEKS = 6

export interface Week {
	/** its first day, an ISO date */
	readonly start: string
	/** "Nov 24 – Nov 30" */
	readonly label: string
	/** points closed in it */
	readonly points: number
	readonly issues: number
}

export interface Bucket {
	readonly id: string
	readonly label: string
	readonly value: number
}

export interface Load {
	/** a person's id, or "none" for the unassigned */
	readonly id: string
	readonly label: string
	/** open points on them */
	readonly value: number
	readonly issues: number
	readonly started: number
}

export interface Insights {
	readonly weeks: ReadonlyArray<Week>
	/** median days from started to done, over the weeks shown; null when nothing closed */
	readonly cycleTime: number | null
	/** the same median over the weeks before, to compare against */
	readonly cycleTimeBefore: number | null
	readonly cycleTimes: ReadonlyArray<Bucket>
	readonly workload: ReadonlyArray<Load>
	readonly open: number
	/** the cycle going on now, for its burn-up over the team's issues */
	readonly cycle: Cycle | null
}

const median = (values: ReadonlyArray<number>): number | null => {
	if (values.length === 0) return null
	const sorted = [...values].sort((a, b) => a - b)
	const mid = Math.floor(sorted.length / 2)
	return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2
}

/** Days from started to done, to a tenth; null for an issue that skipped a step. */
export const daysToDone = (issue: Item): number | null => {
	const { startedAt, completedAt } = issue.values
	if (typeof startedAt !== "string" || typeof completedAt !== "string") return null
	return Math.max(0, Math.round(((Date.parse(completedAt) - Date.parse(startedAt)) / DAY) * 10) / 10)
}

const BUCKETS = [
	{ id: "day", label: "Under a day", below: 1 },
	{ id: "days", label: "1 to 3 days", below: 3 },
	{ id: "week", label: "3 to 7 days", below: 7 },
	{ id: "longer", label: "Over a week", below: Infinity },
] as const

/** A team's issues; every one when `team` is null. */
export const teamIssues = (issues: ReadonlyArray<Item>, team: string | null) => issues.filter((i) => team === null || issueValues(i).team === team)

/** A team's insights at `now`; every team's when `team` is null. */
export const insightsOf = (issues: ReadonlyArray<Item>, team: string | null, { cycles, states }: Pick<Workspace, "cycles" | "states">, now: string, locale?: string): Insights => {
	const mine = teamIssues(issues, team)
	const first = addDays(now, -7 * WEEKS + 1)
	const doneAt = (i: Item) => (isDone(states, i) && typeof i.values["completedAt"] === "string" ? (i.values["completedAt"] as string).slice(0, 10) : null)
	const weeks = Array.from({ length: WEEKS }, (_, n) => {
		const start = addDays(first, n * 7)
		const end = addDays(start, 7)
		const closed = mine.filter((i) => {
			const at = doneAt(i)
			return at !== null && at >= start && at < end
		})
		return { start, label: `${shortDate(start, now, locale)} – ${shortDate(addDays(start, 6), now, locale)}`, points: closed.reduce((s, i) => s + points(i), 0), issues: closed.length }
	})
	const timesBetween = (from: string, to: string) => mine.flatMap((i) => {
		const at = doneAt(i)
		const days = daysToDone(i)
		return at !== null && at >= from && at < to && days !== null ? [days] : []
	})
	const recent = timesBetween(first, addDays(now, 1))
	const open = mine.filter((i) => !isClosed(states, i))
	const loads = new Map<string, Load>()
	for (const issue of open) {
		const who = typeof issue.values["assignee"] === "string" ? issue.values["assignee"] : "none"
		const was = loads.get(who) ?? { id: who, label: who === "none" ? "No assignee" : personName(who), value: 0, issues: 0, started: 0 }
		const started = statusCategory(states, issue) === "started"
		loads.set(who, { ...was, value: was.value + points(issue), issues: was.issues + 1, started: was.started + (started ? 1 : 0) })
	}
	const cycle = cycles.find((c) => cycleState(c, now) === "current") ?? null
	return {
		weeks,
		cycleTime: median(recent),
		cycleTimeBefore: median(timesBetween(addDays(first, -7 * WEEKS), first)),
		cycleTimes: BUCKETS.map((b, n) => ({
			id: b.id,
			label: b.label,
			value: recent.filter((d) => d < b.below && (n === 0 || d >= BUCKETS[n - 1]!.below)).length,
		})),
		workload: [...loads.values()].sort((a, b) => b.value - a.value || a.label.localeCompare(b.label)),
		open: open.length,
		cycle,
	}
}
