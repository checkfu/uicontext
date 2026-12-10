import { formatNumber } from "../../../domain/Format.ts"
import { type Budget, chatsOf, me, ownerOf, usageOf, type Workspace } from "./Workspace.ts"

// What the agents cost, cut three ways (by model, by repository, by person), and the budget's alerts:
// the shares of the budget at which owners hear about spend. The usage page on the web and on a phone
// read the same breakdowns and the same notice.

/** Tokens and spend for one model, repository or person. */
export interface Share {
	readonly id: string
	readonly name: string
	readonly tokens: number
	readonly cost: number
}

export type UsageCut = "model" | "repo" | "person"

/** The shares of a budget an owner may hear about, in percent. */
export const ALERT_STEPS: ReadonlyArray<number> = [50, 75, 90, 100]

const spent = (s: { readonly tokens: number; readonly cost: number }) => s.tokens > 0 || s.cost > 0

/**
 * Spend cut by model, repository or person, most first; only what spent anything. `nameOf` names an
 * id (a model's or repository's); a person is named already.
 */
export const usageBy = (workspaces: ReadonlyArray<Workspace>, cut: UsageCut, nameOf: (id: string) => string = (id) => id): ReadonlyArray<Share> => {
	const sums = new Map<string, { tokens: number; cost: number }>()
	const add = (id: string, tokens: number, cost: number) => {
		const sum = sums.get(id) ?? { tokens: 0, cost: 0 }
		sums.set(id, { tokens: sum.tokens + tokens, cost: sum.cost + cost })
	}
	for (const w of workspaces) {
		if (cut === "model") for (const turn of chatsOf(w).flatMap((c) => c.turns)) add(turn.model, turn.tokens, turn.cost)
		else {
			const u = usageOf(w)
			add(cut === "repo" ? w.repo : ownerOf(w, me.name), u.tokens, u.cost)
		}
	}
	return [...sums].map(([id, s]) => ({ id, name: cut === "person" ? id : nameOf(id), ...s })).filter(spent).sort((a, b) => b.cost - a.cost || b.tokens - a.tokens)
}

/** The alerts a budget sends, lowest first; none when it names none. */
export const alertsOf = (budget: Budget): ReadonlyArray<number> => [...(budget.alerts ?? [])].sort((a, b) => a - b)

/** Why these alerts can't be kept, or null: each a whole percent from 1 to 100, at most four. */
export const alertsProblem = (alerts: ReadonlyArray<number>): string | null =>
	alerts.length > 4 ? "Pick at most four alerts."
		: alerts.some((a) => !Number.isInteger(a) || a < 1 || a > 100) ? "Alerts are whole percents from 1 to 100."
		: null

/** The highest alert spend has passed, or null: the notice the usage page shows. */
export const crossedAlert = (used: number, budget: Budget): number | null => {
	if (budget.dollars <= 0) return null
	const share = (used / budget.dollars) * 100
	return alertsOf(budget).filter((a) => share >= a).at(-1) ?? null
}

/** "You’ve used 82% of this month’s budget." with what happens next, or null under every alert. */
export const alertNotice = (used: number, budget: Budget): string | null => {
	const crossed = crossedAlert(used, budget)
	if (crossed === null) return null
	const share = Math.floor((used / budget.dollars) * 100)
	return share >= 100
		? `The budget for ${budget.period} is spent. ${budget.atLimit ?? "New turns wait until it resets."}`
		: `You’ve used ${formatNumber(share)}% of the budget for ${budget.period}.${budget.resets === undefined ? "" : ` ${budget.resets}.`}`
}
