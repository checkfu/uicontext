import { Locator, TestHost } from "effect/ui/testing"
import { Effect, Layer } from "effect"
import { TestClock } from "effect/testing"
import { describe, expect, it } from "vitest"
import { DashboardTemplate } from "../../src/templates/saas-dashboard/App.ts"
import { ClockOffset, sampleClock, sampleNow } from "../../src/templates/shared/clock.ts"
import { SampleLatency } from "../../src/templates/shared/sample.ts"
import { run } from "../kit-harness.ts"

// The templates run on the sample data's time by default. A host that serves a template real data
// provides `ClockOffset` 0, and then the template's clock is the Effect clock itself.

const onTestClock = <A, E>(effect: Effect.Effect<A, E>, layer: Layer.Layer<never> = Layer.empty) =>
	Effect.runPromise(effect.pipe(Effect.provide(Layer.mergeAll(TestClock.layer(), layer))))

describe("template clock", () => {
	it("reads the sample time by default", () =>
		onTestClock(Effect.gen(function* () {
			const offset = yield* ClockOffset
			// the offset puts the clock at the sample's time when the module loaded, which was after the process started
			const sinceLoad = offset - (Date.parse(sampleNow) - Date.now())
			expect(sinceLoad).toBeGreaterThanOrEqual(0)
			expect(sinceLoad).toBeLessThanOrEqual(performance.now() + 1)
			expect(yield* sampleClock).toBe(offset)
			yield* TestClock.adjust("1 minute")
			expect(yield* sampleClock).toBe(offset + 60_000)
		})))

	it("reads the Effect clock exactly once a host provides ClockOffset 0", () =>
		onTestClock(Effect.gen(function* () {
			expect(yield* sampleClock).toBe(0)
			yield* TestClock.adjust("15 seconds")
			expect(yield* sampleClock).toBe(15_000)
		}), Layer.succeed(ClockOffset, 0)))

	it("starts a template on real time, page and relative times alike, with ClockOffset 0", () =>
		run(Effect.gen(function* () {
			const root = yield* TestHost.mount(DashboardTemplate, {})
			for (let i = 0; i < 20 && root.all(Locator.text("Bluefin Analytics", { exact: false })).length === 0; i++) yield* TestHost.settle
			const model = root.model() as { readonly now: string; readonly syncedAt: string | null }
			expect(Math.abs(Date.parse(model.now) - Date.now())).toBeLessThan(5_000)
			expect(model.syncedAt).toBe(model.now)
			expect(root.all(Locator.text("Synced just now")).length).toBe(1)
		}).pipe(Effect.provide(Layer.mergeAll(Layer.succeed(SampleLatency, 0), Layer.succeed(ClockOffset, 0))))), 30_000)

	it("starts a template on the sample time by default", () =>
		run(Effect.gen(function* () {
			const root = yield* TestHost.mount(DashboardTemplate, {})
			yield* TestHost.settle
			const model = root.model() as { readonly now: string }
			expect(Math.abs(Date.parse(model.now) - (Date.now() + (yield* ClockOffset)))).toBeLessThan(5_000)
		}).pipe(Effect.provide(Layer.succeed(SampleLatency, 0)))), 30_000)
})
