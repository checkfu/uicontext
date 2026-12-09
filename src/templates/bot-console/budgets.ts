import { Schema } from "effect"
import { formatCost } from "../../domain/Format.ts"
import { formatTime } from "../../domain/Time.ts"
import type { UsageRow } from "./usage.ts"

// Monthly budgets: one for the team, the sum of every bot, and one for any bot. What a running turn
// keeps back is held until it ends. Once a month's use and holds reach a limit, the next turn is
// refused in words, until the month turns or an owner or admin raises the limit. Dollars throughout.

/** The limits that are set: the team's, and each bot's that has one. */
export const Limits = /* @__PURE__ */ Schema.Struct({
	team: Schema.NullOr(Schema.Number),
	bots: Schema.Record(Schema.String, Schema.Number),
})
export type Limits = typeof Limits.Type

/** One budget this month: the team's (no bot) or a bot's. A null limit is none. */
export const Budget = /* @__PURE__ */ Schema.Struct({
	bot: Schema.NullOr(Schema.String),
	limit: Schema.NullOr(Schema.Number),
	used: Schema.Number,
	/** kept back by turns still running */
	held: Schema.Number,
})
export type Budget = typeof Budget.Type

export const Budgets = /* @__PURE__ */ Schema.Struct({
	team: Budget,
	bots: Schema.Array(Budget),
	/** ISO day the month's use starts again */
	resets: Schema.String,
	/** owners and admins set limits; everyone else reads them */
	canSet: Schema.Boolean,
})
export type Budgets = typeof Budgets.Type

/** What a running turn keeps back until it ends. */
export const TURN_HOLD = 0.05
/** The largest limit, so a typo can't take the brakes off. */
export const MAX_LIMIT = 100_000

/** The first day of the next month, when use starts again. */
export const resetsOn = (now: number): string => {
	const d = new Date(now)
	return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1)).toISOString().slice(0, 10)
}

/** "Resets Jan 1" */
export const resetsWords = (day: string): string =>
	`Resets ${formatTime(`${day}T00:00:00Z`, { locale: "en-US", timeZone: "UTC" }, { month: "short", day: "numeric" })}`

/** Dollars this month, from the first of the month through today, for one bot or all. */
export const usedThisMonth = (rows: ReadonlyArray<UsageRow>, now: number, bot?: string): number => {
	const first = new Date(now).toISOString().slice(0, 8) + "01"
	return Math.round(rows.filter((r) => r.day >= first && (bot === undefined || r.bot === bot)).reduce((sum, r) => sum + r.cost, 0) * 100) / 100
}

/** At the limit: the next turn would pass it. */
export const stopped = (b: Budget): boolean => b.limit !== null && b.used + b.held + TURN_HOLD > b.limit

/** Why a turn didn't start, for the person who asked: the bot's own budget first, then the team's. */
export const budgetRefusal = (bot: { readonly id: string; readonly name: string }, budgets: Budgets): string | undefined => {
	const own = budgets.bots.find((b) => b.bot === bot.id)
	const over = own !== undefined && stopped(own) ? { who: bot.name, b: own } : stopped(budgets.team) ? { who: "The team", b: budgets.team } : undefined
	if (over === undefined || over.b.limit === null) return undefined
	return `${over.who} has used its ${formatCost(over.b.limit)} monthly budget (${formatCost(over.b.used)} so far). It runs again when the month turns, or an owner can raise the limit in Usage.`
}

/** Why a new limit isn't allowed, or undefined. Null removes the limit. */
export const limitProblem = (limit: number | null): string | undefined =>
	limit === null ? undefined
		: !Number.isFinite(limit) || limit <= 0 ? "Enter an amount above $0."
		: limit > MAX_LIMIT ? `The limit can't be above ${formatCost(MAX_LIMIT)}.`
		: undefined

/** The limits with one set or removed: no bot is the team's. */
export const withLimit = (limits: Limits, bot: string | null, limit: number | null): Limits => {
	if (bot === null) return { ...limits, team: limit }
	const { [bot]: _, ...rest } = limits.bots
	return { ...limits, bots: limit === null ? rest : { ...rest, [bot]: limit } }
}
