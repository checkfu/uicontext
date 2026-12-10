import { Schema } from "effect"
import { Query } from "effect/ui"
import { formatMoney } from "../../../domain/Format.ts"

// AI credits: what the AI's runs draw on. Credits come in pools (promotional, support, purchased), each
// grant with an expiry; a run takes from the grant that ends soonest. Admins add credits, turn on an
// automatic reload, set spend limits (for the workspace, a person or a feature, per day, week or month)
// and switch features off. Every run is admitted first: a feature switched off, a balance too low or
// a limit it would pass refuses it with a sentence. Amounts are US dollars.

export const CURRENCY = "USD"
/** The smallest top-up, and the least an automatic reload adds. */
export const MIN_TOP_UP = 10
export const MIN_RELOAD = 50

export const CreditPool = /* @__PURE__ */ Schema.Literals(["promotional", "support", "purchased"])
export type CreditPool = typeof CreditPool.Type
export const poolLabel: Readonly<Record<CreditPool, string>> = { promotional: "Promotional", support: "From support", purchased: "Purchased" }

/** The runs that draw on credits. */
export const AiFeature = /* @__PURE__ */ Schema.Literals(["writer", "ask", "triage", "delegation", "theme_finder", "loop"])
export type AiFeature = typeof AiFeature.Type
export const aiFeatureName: Readonly<Record<AiFeature, string>> = {
	writer: "AI writing",
	ask: "Ask",
	triage: "Triage suggestions",
	delegation: "Delegating to agents",
	theme_finder: "Finding feedback themes",
	loop: "Loops",
}
/** What a run costs in the sample: a backend meters the model's tokens instead. */
export const runCost: Readonly<Record<AiFeature, number>> = { writer: 0.04, ask: 0.03, triage: 0.02, delegation: 0.6, theme_finder: 0.15, loop: 0.25 }

export const SpendPeriod = /* @__PURE__ */ Schema.Literals(["daily", "weekly", "monthly"])
export type SpendPeriod = typeof SpendPeriod.Type
export const periodLabel: Readonly<Record<SpendPeriod, string>> = { daily: "today", weekly: "this week", monthly: "this month" }
export const periodName: Readonly<Record<SpendPeriod, string>> = { daily: "Daily", weekly: "Weekly", monthly: "Monthly" }

export const SpendScope = /* @__PURE__ */ Schema.Union([
	Schema.TaggedStruct("Workspace", {}),
	Schema.TaggedStruct("Person", { person: Schema.String }),
	Schema.TaggedStruct("Feature", { feature: AiFeature }),
])
export type SpendScope = typeof SpendScope.Type

export const SpendLimit = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	scope: SpendScope,
	/** the most it may spend in a period */
	cap: Schema.Number,
	period: SpendPeriod,
	/** spent in the period so far */
	spent: Schema.Number,
})
export type SpendLimit = typeof SpendLimit.Type

export const CreditGrant = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	pool: CreditPool,
	/** what's left of it */
	left: Schema.Number,
	/** what it started with */
	amount: Schema.Number,
	/** ISO time it ends */
	expires: Schema.String,
})
export type CreditGrant = typeof CreditGrant.Type

export const CreditUse = /* @__PURE__ */ Schema.Struct({ id: Schema.String, feature: AiFeature, person: Schema.String, amount: Schema.Number, at: Schema.String })
export type CreditUse = typeof CreditUse.Type

export const Credits = /* @__PURE__ */ Schema.Struct({
	grants: Schema.Array(CreditGrant),
	reload: Schema.Struct({ on: Schema.Boolean, below: Schema.Number, add: Schema.Number }),
	limits: Schema.Array(SpendLimit),
	/** newest first */
	uses: Schema.Array(CreditUse),
	/** the features switched off */
	off: Schema.Array(AiFeature),
})
export type Credits = typeof Credits.Type

export const CreditChange = /* @__PURE__ */ Schema.Union([
	Schema.TaggedStruct("TopUp", { amount: Schema.Number }),
	Schema.TaggedStruct("Reload", { on: Schema.Boolean, below: Schema.Number, add: Schema.Number }),
	Schema.TaggedStruct("SetLimit", { scope: SpendScope, cap: Schema.Number, period: SpendPeriod }),
	Schema.TaggedStruct("ClearLimit", { id: Schema.String }),
	Schema.TaggedStruct("Switch", { feature: AiFeature, on: Schema.Boolean }),
])
export type CreditChange = typeof CreditChange.Type

export const CreditsTag = Query.Tag("issue-tracker/credits")

const cents = (n: number) => Math.round(n * 100) / 100
/** "$12.40" */
export const dollars = (n: number) => formatMoney(n, CURRENCY, {}, "en-US")

/** Grants not yet ended, soonest to end first: the order a run draws on them. */
export const liveGrants = (credits: Credits, now: string) => credits.grants.filter((g) => g.expires > now && g.left > 0).toSorted((a, b) => a.expires.localeCompare(b.expires))
export const balanceOf = (credits: Credits, now: string) => cents(liveGrants(credits, now).reduce((n, g) => n + g.left, 0))
export const poolBalance = (credits: Credits, pool: CreditPool, now: string) => cents(liveGrants(credits, now).filter((g) => g.pool === pool).reduce((n, g) => n + g.left, 0))

/** Who a limit binds, as the page says it. */
export const scopeLabel = (scope: SpendScope, nameOf: (id: string) => string) =>
	scope._tag === "Workspace" ? "Workspace" : scope._tag === "Person" ? nameOf(scope.person) : aiFeatureName[scope.feature]
export const sameScope = (a: SpendScope, b: SpendScope) => scopeLabel(a, String) === scopeLabel(b, String) && a._tag === b._tag

/** Whether a limit counts a run of `feature` by `person`. */
const binds = (limit: SpendLimit, feature: AiFeature, person: string) =>
	limit.scope._tag === "Workspace" || (limit.scope._tag === "Person" && limit.scope.person === person) || (limit.scope._tag === "Feature" && limit.scope.feature === feature)

/** Why a run can't start, as a sentence, or null when it may. */
export const admission = (credits: Credits, run: { readonly feature: AiFeature; readonly person: string; readonly cost: number }, now: string, nameOf: (id: string) => string): string | null => {
	if (credits.off.includes(run.feature)) return `${aiFeatureName[run.feature]} is switched off. An admin turns it on under Settings, Credits.`
	if (balanceOf(credits, now) < run.cost) return "The workspace is out of AI credits. An admin adds more under Settings, Credits."
	const over = credits.limits.find((l) => binds(l, run.feature, run.person) && l.spent + run.cost > l.cap)
	if (over !== undefined) return `That would pass the ${scopeLabel(over.scope, nameOf)} limit of ${dollars(over.cap)} ${periodLabel[over.period]}. An admin can raise it under Settings, Credits.`
	return null
}

/** The credits after a run: taken from the grants that end soonest, counted against each limit it binds. */
export const charge = (credits: Credits, use: CreditUse, now: string): Credits => {
	let owed = use.amount
	const order = liveGrants(credits, now).map((g) => g.id)
	const grants = credits.grants.map((g) => ({ ...g }))
	for (const id of order) {
		const grant = grants.find((g) => g.id === id)!
		const take = Math.min(grant.left, owed)
		grant.left = cents(grant.left - take)
		owed = cents(owed - take)
		if (owed <= 0) break
	}
	return {
		...credits,
		grants,
		limits: credits.limits.map((l) => (binds(l, use.feature, use.person) ? { ...l, spent: cents(l.spent + use.amount) } : l)),
		uses: [use, ...credits.uses],
	}
}

/** Why a change isn't allowed, as a sentence, or null. */
export const changeProblem = (change: CreditChange): string | null => {
	switch (change._tag) {
		case "TopUp": return !Number.isFinite(change.amount) || change.amount < MIN_TOP_UP ? `The smallest top-up is ${dollars(MIN_TOP_UP)}.` : null
		case "Reload": return change.on && (!Number.isFinite(change.add) || change.add < MIN_RELOAD) ? `An automatic reload adds at least ${dollars(MIN_RELOAD)}.` : change.on && (!Number.isFinite(change.below) || change.below <= 0) ? "Set the balance that starts a reload." : null
		case "SetLimit": return !Number.isFinite(change.cap) || change.cap <= 0 ? "A limit is more than $0." : null
		default: return null
	}
}

/** Whether a feature is on: a switched-off one hides where it starts. */
export const featureOn = (credits: Pick<Credits, "off">, feature: AiFeature) => !credits.off.includes(feature)

/** How far back the spending shows. */
export const UsageRange = /* @__PURE__ */ Schema.Literals(["day", "week", "month", "all"])
export type UsageRange = typeof UsageRange.Type
export const usageRangeName: Readonly<Record<UsageRange, string>> = { day: "24 hours", week: "7 days", month: "30 days", all: "All" }
const rangeDays: Readonly<Record<Exclude<UsageRange, "all">, number>> = { day: 1, week: 7, month: 30 }
/** The uses inside the range, up to `now`. */
export const usesIn = (uses: ReadonlyArray<CreditUse>, range: UsageRange, now: string): ReadonlyArray<CreditUse> => {
	if (range === "all") return uses
	const from = new Date(Date.parse(now) - rangeDays[range] * 86_400_000).toISOString()
	return uses.filter((u) => u.at > from && u.at <= now)
}
export const spentOf = (uses: ReadonlyArray<CreditUse>) => cents(uses.reduce((n, u) => n + u.amount, 0))

/** Spent so far by each key, largest first. */
export const totalsBy = (uses: ReadonlyArray<CreditUse>, key: (use: CreditUse) => string): ReadonlyArray<{ readonly key: string; readonly amount: number }> => {
	const totals = new Map<string, number>()
	for (const use of uses) totals.set(key(use), cents((totals.get(key(use)) ?? 0) + use.amount))
	return [...totals].map(([k, amount]) => ({ key: k, amount })).toSorted((a, b) => b.amount - a.amount)
}
