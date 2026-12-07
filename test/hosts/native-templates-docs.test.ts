import { TestDevice } from "@effect/ui-native/testing"
import { RouterStack } from "effect/ui"
import { Locator, Play, TestHost } from "effect/ui/testing"
import { Effect, Layer, type Scope } from "effect"
import { describe, it } from "vitest"
import { SampleLatency } from "../../src/templates/shared/sample.ts"
import { WorkNative } from "../../src/templates/work/native/App.ts"
import { WorkRoute } from "../../src/templates/work/routes.ts"
import { role } from "./native.ts"

// The docs and agent templates on a phone, driven as a person would: the screens over the browser's
// routes, queries and sample services, on a native stack.

const fast = Layer.succeed(SampleLatency, 0)

const layers = (routes: Parameters<typeof RouterStack.layer>[0]) => Layer.mergeAll(TestHost.layer(), TestDevice.layer("ios"), RouterStack.layer(routes), fast)

const run = <A, E>(effect: Effect.Effect<A, E, Scope.Scope | Layer.Success<ReturnType<typeof layers>>>, routes: Parameters<typeof RouterStack.layer>[0]) =>
	effect.pipe(Effect.scoped, Effect.provide(layers(routes)), Effect.runPromise)

const press = { x: 0, y: 0 }

describe("work on a phone", () => {
	it("opens a task that needs you, approves its email, and pauses a scheduled task", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(WorkNative, RouterStack.props(WorkRoute))
				yield* play.expect(role("heading", { name: "What do you want done?" })).toExist()
				yield* play.fire(Locator.testId("task-row-november-invoices"), "press", press)
				const ask = Locator.testId("ask-november-invoices-6")
				yield* play.expect(role("heading", { name: "Email the 3 vendors about their invoices" })).toExist()
				yield* play.fire(role("button", { name: "Send" }).pipe(Locator.inside(ask)), "press", press)
				yield* play.expect(role("button", { name: "Send" }).pipe(Locator.inside(ask))).toBeAbsent()
				yield* play.expect(Locator.text("Send · Callum Reid").pipe(Locator.inside(ask))).toExist()

				yield* play.fire(role("button", { name: /^Back/u }), "press", press)
				yield* play.fire(role("tab", { name: /^Scheduled/u }), "press", press)
				const triage = Locator.testId("scheduled-morning-triage")
				yield* play.expect(role("heading", { name: "Morning inbox triage" })).toExist()
				yield* play.fire(role("switch", { name: "Run Morning inbox triage on schedule" }), "change", { checked: false })
				yield* play.expect(Locator.text("· Paused").pipe(Locator.inside(triage))).toExist()
			}),
			{ routes: WorkRoute },
		))
})
