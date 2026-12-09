import { Effect, Layer } from "effect"
import { TestClock } from "effect/testing"
import { describe, expect, it } from "vitest"
import { SampleLatency } from "../../src/templates/shared/sample.ts"
import { sampleNow } from "../../src/templates/shared/clock.ts"
import { admission, balanceOf, charge, type Credits as CreditBook } from "../../src/templates/issue-tracker/domain/Credits.ts"
import { limitProps } from "../../src/templates/issue-tracker/credits.ts"
import { Assist } from "../../src/templates/issue-tracker/services/Assist.ts"
import { Credits } from "../../src/templates/issue-tracker/services/Credits.ts"
import { Issues } from "../../src/templates/issue-tracker/services/Issues.ts"

// AI credits: a run takes from the credits that end soonest; a feature switched off, an empty balance
// or a spend limit it would pass refuses it with a sentence, and the run never starts.

const run = <A, E>(effect: Effect.Effect<A, E, Assist | Issues | Credits | TestClock.TestClock>) =>
	effect.pipe(
		Effect.provide(Assist.sample.pipe(Layer.provideMerge(Layer.mergeAll(Issues.sample, Credits.sample)))),
		Effect.provide(Layer.mergeAll(Layer.succeed(SampleLatency, 0), TestClock.layer())),
		Effect.runPromise,
	)

const book: CreditBook = {
	grants: [
		{ id: "late", pool: "purchased", amount: 10, left: 10, expires: "2027-06-01T00:00:00.000Z" },
		{ id: "soon", pool: "promotional", amount: 1, left: 0.5, expires: "2026-12-05T00:00:00.000Z" },
		{ id: "gone", pool: "promotional", amount: 5, left: 5, expires: "2026-11-01T00:00:00.000Z" },
	],
	reload: { on: false, below: 0, add: 0 },
	limits: [{ id: "l", scope: { _tag: "Person", person: "noor" }, cap: 1, period: "daily", spent: 0.9 }],
	uses: [],
	off: ["delegation"],
}
const name = (id: string) => (id === "noor" ? "Noor Patel" : id)

describe("issue tracker: AI credits", () => {
	it("draws on the credits that end soonest and leaves ended ones out", () => {
		expect(balanceOf(book, sampleNow)).toBe(10.5)
		const after = charge(book, { id: "u", feature: "writer", person: "kwame", amount: 0.7, at: sampleNow }, sampleNow)
		expect(after.grants.map((g) => g.left)).toEqual([9.8, 0, 5])
		expect(after.uses).toHaveLength(1)
	})

	it("refuses a switched-off feature, a limit it would pass and an empty balance, each with why", () => {
		expect(admission(book, { feature: "delegation", person: "kwame", cost: 0.6 }, sampleNow, name)).toMatch(/Delegating to agents is switched off/u)
		expect(admission(book, { feature: "writer", person: "noor", cost: 0.2 }, sampleNow, name)).toMatch(/Noor Patel limit of \$1\.00 today/u)
		expect(admission(book, { feature: "writer", person: "noor", cost: 0.04 }, sampleNow, name)).toBeNull()
		expect(admission({ ...book, grants: [] }, { feature: "writer", person: "kwame", cost: 0.04 }, sampleNow, name)).toMatch(/out of AI credits/u)
		expect(limitProps(book.limits[0]!)).toMatchObject({ label: "Noor Patel", used: 0.9, limit: 1, currency: "USD", period: "today" })
	})

	it("charges the AI menu's drafts, and refuses them once AI writing is switched off", () =>
		run(Effect.gen(function* () {
			const assist = yield* Assist
			const credits = yield* Credits
			const before = yield* credits.credits
			yield* assist.ask({ entity: "issue", ref: "WEB-43", label: "", action: "spec", language: "" })
			const after = yield* credits.credits
			expect(after.uses.length).toBe(before.uses.length + 1)
			expect(after.uses[0]).toMatchObject({ feature: "writer", person: "kwame", amount: 0.04 })
			expect((yield* Effect.flip(credits.change({ _tag: "TopUp", amount: 5 }))).reason).toMatch(/smallest top-up/u)
			yield* credits.change({ _tag: "Switch", feature: "writer", on: false })
			expect((yield* Effect.flip(assist.ask({ entity: "issue", ref: "WEB-43", label: "", action: "spec", language: "" }))).reason).toMatch(/AI writing is switched off/u)
			yield* credits.change({ _tag: "SetLimit", scope: { _tag: "Workspace" }, cap: 300, period: "monthly" })
			expect((yield* credits.credits).limits.find((l) => l.scope._tag === "Workspace")?.cap).toBe(300)
		})))
})
