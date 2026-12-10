import { Effect, Layer } from "effect"
import { TestClock } from "effect/testing"
import { describe, expect, it } from "vitest"
import { SampleLatency } from "../../src/templates/shared/sample.ts"
import { HAND_STEP_MS } from "../../src/templates/issue-tracker/domain/Handoff.ts"
import { Credits } from "../../src/templates/issue-tracker/services/Credits.ts"
import { Issues } from "../../src/templates/issue-tracker/services/Issues.ts"

// Handing an issue to an agent in another app: it reports its steps, a coding agent's pull request
// links back to the issue, and an agent that doesn't code needs to be told what to do.

const run = <A, E>(effect: Effect.Effect<A, E, Issues | Credits | TestClock.TestClock>) =>
	effect.pipe(
		Effect.provide(Layer.mergeAll(Issues.sample, Credits.sample)),
		Effect.provide(Layer.mergeAll(Layer.succeed(SampleLatency, 0), TestClock.layer())),
		Effect.runPromise,
	)

const ask = { app: "code", agent: "builder", repository: "northwind/web", branch: "", base: "", instructions: "Keep the old API" }

describe("issue tracker: hand-off", () => {
	it("hands an issue to a coding agent, follows its steps, and links its pull request", () =>
		run(Effect.gen(function* () {
			const issues = yield* Issues
			const options = yield* issues.handoffOptions
			expect(options.offers.find((o) => o.state === "unreachable")?.app.name).toBe("Docs")
			expect(yield* issues.handoff("WEB-41")).toBeNull()
			yield* issues.handOff("WEB-41", ask)
			const started = yield* issues.handoff("WEB-41")
			expect(started?.agent.name).toBe("Builder at Code")
			expect(started?.session.steps.map((s) => s.title)).toEqual(["Keep the old API"])
			expect(yield* Effect.flip(issues.handOff("WEB-41", ask))).toMatchObject({ reason: "Builder at Code is still working on WEB-41." })
			expect((yield* issues.get("WEB-41")).pullRequests.some((p) => p.author.startsWith("Opened by Builder"))).toBe(false)
			yield* TestClock.adjust(HAND_STEP_MS * 5)
			const done = yield* issues.handoff("WEB-41")
			expect(done?.session.status).toBe("succeeded")
			const pull = (yield* issues.get("WEB-41")).pullRequests.find((p) => p.author.startsWith("Opened by Builder"))
			expect(pull).toMatchObject({ repository: "northwind/web", head: "builder/web-41", base: "main", state: "open" })
			expect((yield* issues.get("WEB-41")).activity.at(-1)).toMatchObject({ action: "handed the issue to", to: { label: "Builder at Code" } })
			expect(yield* Effect.flip(issues.changeHandoff("WEB-41", { _tag: "Stop" }))).toMatchObject({ reason: "It has already finished. Hand it again to give it more." })
		})))

	it("refuses an agent that doesn't code without instructions, and stops one that's working", () =>
		run(Effect.gen(function* () {
			const issues = yield* Issues
			expect(yield* Effect.flip(issues.handOff("WEB-41", { ...ask, app: "support", agent: "concierge", instructions: "" }))).toMatchObject({ reason: "Tell Concierge what to do." })
			expect(yield* Effect.flip(issues.handOff("WEB-41", { ...ask, app: "docs", agent: "writer" }))).toMatchObject({ reason: "That agent isn't offered any more." })
			yield* issues.handOff("WEB-41", { ...ask, app: "support", agent: "concierge", instructions: "Tell the customers" })
			yield* TestClock.adjust(HAND_STEP_MS)
			yield* issues.changeHandoff("WEB-41", { _tag: "Stop" })
			yield* TestClock.adjust(HAND_STEP_MS * 5)
			const stopped = yield* issues.handoff("WEB-41")
			expect(stopped?.session.status).toBe("stopped")
			expect(stopped?.session.answer).toBe("Stopped before it finished. Nothing was sent.")
			expect((yield* issues.get("WEB-41")).pullRequests.some((p) => p.author.includes("Concierge"))).toBe(false)
		})))
})
