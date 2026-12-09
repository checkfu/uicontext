import { Context, Effect, Layer, Ref } from "effect"
import { sampleClock, sampleNow } from "../../shared/clock.ts"
import { read, roundTrip, type Unreachable } from "../../shared/sample.ts"
import { admission, type AiFeature, balanceOf, changeProblem, charge, type CreditChange, type Credits as CreditBook, runCost, sameScope } from "../domain/Credits.ts"
import { IssueRefused } from "../domain/Issue.ts"
import { personName } from "../domain/Workspace.ts"

// AI credits, as a billing backend keeps them: grants by pool, an automatic reload, spend limits and
// switches. Every AI run asks `spend` first; a refusal is a sentence the page shows, and the run never
// starts. Implement `Credits` over your billing backend and point `CreditsLive` at it.

export class Credits extends Context.Service<Credits, {
	readonly credits: Effect.Effect<CreditBook, Unreachable>
	/** an admin's change: a top-up, the reload, a spend limit, a feature switch */
	readonly change: (change: CreditChange) => Effect.Effect<void, IssueRefused>
	/** admits a run and charges for it, or refuses it with why */
	readonly spend: (run: { readonly feature: AiFeature; readonly person: string }) => Effect.Effect<void, IssueRefused>
}>()("issue-tracker/Credits") {
	static readonly sample = Layer.effect(Credits, Effect.gen(function* () {
		const day = 86_400_000
		const at = (ms: number) => new Date(Date.parse(sampleNow) + ms).toISOString()
		const state = yield* Ref.make<CreditBook>({
			grants: [
				{ id: "promo-1", pool: "promotional", amount: 50, left: 18.4, expires: at(12 * day) },
				{ id: "support-1", pool: "support", amount: 20, left: 20, expires: at(40 * day) },
				{ id: "buy-1", pool: "purchased", amount: 200, left: 141.75, expires: at(300 * day) },
				{ id: "promo-0", pool: "promotional", amount: 25, left: 0, expires: at(-20 * day) },
			],
			reload: { on: false, below: 20, add: 100 },
			limits: [
				{ id: "limit-ws", scope: { _tag: "Workspace" }, cap: 250, period: "monthly", spent: 212.3 },
				{ id: "limit-delegation", scope: { _tag: "Feature", feature: "delegation" }, cap: 40, period: "weekly", spent: 38.4 },
			],
			uses: [
				{ id: "use-4", feature: "writer", person: "kwame", amount: 0.04, at: at(-2 * 3_600_000) },
				{ id: "use-3", feature: "delegation", person: "noor", amount: 0.6, at: at(-5 * 3_600_000) },
				{ id: "use-2", feature: "triage", person: "elliot", amount: 0.02, at: at(-day) },
				{ id: "use-1", feature: "theme_finder", person: "priya", amount: 0.15, at: at(-2 * day) },
			],
			off: [],
		})
		const counter = yield* Ref.make(0)
		const nowIso = Effect.map(sampleClock, (ms) => new Date(ms).toISOString())
		return Credits.of({
			credits: read(Ref.get(state)),
			change: (change) => roundTrip(Effect.gen(function* () {
				const problem = changeProblem(change)
				if (problem !== null) return yield* new IssueRefused({ reason: problem })
				const now = yield* nowIso
				const n = yield* Ref.updateAndGet(counter, (x) => x + 1)
				yield* Ref.update(state, (s): CreditBook => {
					switch (change._tag) {
						// purchased credits last a year
						case "TopUp": return { ...s, grants: [...s.grants, { id: `buy-${n + 1}`, pool: "purchased", amount: change.amount, left: change.amount, expires: new Date(Date.parse(now) + 365 * day).toISOString() }] }
						case "Reload": return { ...s, reload: { on: change.on, below: change.below, add: change.add } }
						case "SetLimit": {
							const was = s.limits.find((l) => sameScope(l.scope, change.scope))
							return was === undefined
								? { ...s, limits: [...s.limits, { id: `limit-${n}`, scope: change.scope, cap: change.cap, period: change.period, spent: 0 }] }
								: { ...s, limits: s.limits.map((l) => (l.id === was.id ? { ...l, cap: change.cap, period: change.period } : l)) }
						}
						case "ClearLimit": return { ...s, limits: s.limits.filter((l) => l.id !== change.id) }
						case "Switch": return { ...s, off: change.on ? s.off.filter((f) => f !== change.feature) : [...s.off.filter((f) => f !== change.feature), change.feature] }
					}
				})
			})),
			spend: (run) => Effect.gen(function* () {
				const now = yield* nowIso
				const s = yield* Ref.get(state)
				const cost = runCost[run.feature]
				const refusal = admission(s, { ...run, cost }, now, personName)
				if (refusal !== null) return yield* new IssueRefused({ reason: refusal })
				const n = yield* Ref.updateAndGet(counter, (x) => x + 1)
				let next = charge(s, { id: `use-${n + 4}`, feature: run.feature, person: run.person, amount: cost, at: now }, now)
				// the reload buys more once the balance falls under its line
				if (next.reload.on && balanceOf(next, now) < next.reload.below) {
					next = { ...next, grants: [...next.grants, { id: `reload-${n}`, pool: "purchased", amount: next.reload.add, left: next.reload.add, expires: new Date(Date.parse(now) + 365 * day).toISOString() }] }
				}
				yield* Ref.set(state, next)
			}),
		})
	}))
}

export const CreditsLive = Credits.sample
