import { TestDevice } from "@effect/ui-native/testing"
import { Router, RouterStack } from "effect/ui"
import { Locator, Play, TestHost } from "effect/ui/testing"
import { Effect, Layer } from "effect"
import { describe, it } from "vitest"
import { AgentStudioNative } from "../../src/templates/agent-studio/native/App.ts"
import { StudioRoute } from "../../src/templates/agent-studio/routes.ts"
import { SampleLatency } from "../../src/templates/shared/sample.ts"

// Usage on a phone: spend cut by model and by repository, and the budget's alerts turned on and off.

const layers = Layer.mergeAll(TestHost.layer(), TestDevice.layer("ios"), RouterStack.layer({ routes: StudioRoute }), Layer.succeed(SampleLatency, 0))
const press = { x: 0, y: 0 }
const run = (effect: Effect.Effect<void, unknown, Layer.Success<typeof layers> | import("effect").Scope.Scope>) =>
	effect.pipe(Effect.scoped, Effect.provide(layers), (e) => e as Effect.Effect<void, unknown>, Effect.runPromise)

const alert = (n: number, on: boolean) =>
	Locator.make(`alert ${n} ${on ? "on" : "off"}`, (root) =>
		Locator.elements(root).filter((node) => node.props?.testID === `alert-${n}` && ((node.props?.accessibilityState as { readonly selected?: boolean } | undefined)?.selected === true) === on))

describe("usage on native", () => {
	it("cuts spend by repository, and turns an alert on and off", () =>
		run(Effect.gen(function* () {
			yield* (yield* Router.Router).navigate("/usage")
			const play = yield* Play.make(AgentStudioNative, RouterStack.props(StudioRoute))
			yield* play.expect(Locator.text("By repository")).toExist()
			yield* play.expect(Locator.text("Owners hear when spend passes each share of the budget.")).toExist()
			yield* play.expect(alert(75, true)).toExist()
			yield* play.expect(alert(50, false)).toExist()
			yield* play.fire(Locator.testId("alert-50"), "press", press)
			yield* play.expect(alert(50, true)).toExist()
			yield* play.fire(Locator.testId("alert-75"), "press", press)
			yield* play.expect(alert(75, false)).toExist()
		})))
})
