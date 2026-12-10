import { Schema } from "effect"

// Goals: aims above the work that gets there. A goal holds records by id (projects, campaigns,
// branches' plans) and can sit under another goal; a parent rolls up everything under it. Each
// record reports its own health; a goal's health is the worst of its records', so one record off
// track shows on every goal above it. The rules are here; an app keeps the goals and the records.

/** How a record is going, by the people who run it. */
export const Health = /* @__PURE__ */ Schema.Literals(["onTrack", "atRisk", "offTrack"])
export type Health = typeof Health.Type

/** Worst first: the order a roll-up reads them in. */
export const healthOrder: ReadonlyArray<Health> = ["offTrack", "atRisk", "onTrack"]

export const Goal = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	name: Schema.String,
	/** the goal it's part of, null at the top */
	parent: Schema.optional(Schema.NullOr(Schema.String)),
	/** the records that get there, by id */
	records: Schema.Array(Schema.String),
})
export type Goal = typeof Goal.Type

type GoalLike = Pick<Goal, "id" | "parent" | "records">

/** The worst of some healths, or undefined when there are none. */
export const worstHealth = (healths: ReadonlyArray<Health>): Health | undefined => healthOrder.find((h) => healths.includes(h))

/** The goals directly under `id`. */
export const childGoals = <G extends GoalLike>(id: string, goals: ReadonlyArray<G>): ReadonlyArray<G> => goals.filter((g) => g.parent === id)

/** Every goal in list order, each followed by those under it, with how deep it sits. A loop still lists each goal once. */
export const goalTree = <G extends GoalLike>(goals: ReadonlyArray<G>): ReadonlyArray<{ readonly goal: G; readonly depth: number }> => {
	const out: Array<{ readonly goal: G; readonly depth: number }> = []
	const seen = new Set<string>()
	const visit = (goal: G, depth: number) => {
		if (seen.has(goal.id)) return
		seen.add(goal.id)
		out.push({ goal, depth })
		for (const child of childGoals(goal.id, goals)) visit(child, depth + 1)
	}
	for (const g of goals) if (g.parent == null || !goals.some((p) => p.id === g.parent)) visit(g, 0)
	for (const g of goals) visit(g, 0)
	return out
}

/** The goal and every one under it, each once. */
const family = <G extends GoalLike>(goal: G, goals: ReadonlyArray<G>): ReadonlyArray<G> => {
	const out = [goal]
	for (let i = 0; i < out.length; i++) for (const child of childGoals(out[i]!.id, goals)) if (!out.includes(child)) out.push(child)
	return out
}

/** Its records and those of every goal under it, each once. */
export const goalRecords = (goal: GoalLike, goals: ReadonlyArray<GoalLike> = []): ReadonlyArray<string> =>
	[...new Set(family(goal, goals).flatMap((g) => g.records))]

/** Why `parent` can't hold goal `id`: it's gone, or it's the goal itself or one under it. */
export type ParentProblem = "missing" | "loop"

export const parentProblem = (goals: ReadonlyArray<GoalLike>, id: string, parent: string | null): ParentProblem | null => {
	if (parent === null) return null
	const target = goals.find((g) => g.id === parent)
	if (target === undefined) return "missing"
	const self = goals.find((g) => g.id === id)
	return self !== undefined && family(self, goals).includes(target) ? "loop" : null
}

export interface HealthRollUp {
	/** the worst of its records', undefined before any reports */
	readonly health: Health | undefined
	readonly onTrack: number
	readonly atRisk: number
	readonly offTrack: number
	/** records that haven't reported yet */
	readonly quiet: number
	readonly records: ReadonlyArray<string>
}

/** A goal's health from its records' (and, given `goals`, those of every goal under it): the worst wins. */
export const goalHealth = (goal: GoalLike, healthOf: (record: string) => Health | undefined, goals: ReadonlyArray<GoalLike> = []): HealthRollUp => {
	const records = goalRecords(goal, goals)
	const healths = records.flatMap((r) => healthOf(r) ?? [])
	const count = (health: Health) => healths.filter((h) => h === health).length
	return { health: worstHealth(healths), onTrack: count("onTrack"), atRisk: count("atRisk"), offTrack: count("offTrack"), quiet: records.length - healths.length, records }
}

/** How much of a goal's work is done: each record's done and total summed, and the share, 0 to 1. */
export const goalProgress = (goal: GoalLike, progressOf: (record: string) => { readonly done: number; readonly total: number } | undefined, goals: ReadonlyArray<GoalLike> = []) => {
	const parts = goalRecords(goal, goals).flatMap((r) => progressOf(r) ?? [])
	const total = parts.reduce((n, p) => n + p.total, 0)
	const done = parts.reduce((n, p) => n + p.done, 0)
	return { done, total, share: total === 0 ? 0 : done / total }
}

/** A goal as a view shows it: the app writes each row from `goalTree`, `goalHealth` and `goalProgress`. */
export interface GoalRow {
	readonly id: string
	readonly name: string
	/** how deep it sits, from `goalTree`; 0 at the top */
	readonly depth?: number | undefined
	/** its page, so the name opens it */
	readonly href?: string | undefined
	/** a short line under the name */
	readonly summary?: string | undefined
	/** from `goalHealth` */
	readonly rollUp?: HealthRollUp | undefined
	/** who owns it, as the app names them */
	readonly owner?: string | undefined
	/** when it's due, as the app writes it */
	readonly target?: string | undefined
	/** from `goalProgress` */
	readonly progress?: { readonly done: number; readonly total: number; readonly share: number } | undefined
}
