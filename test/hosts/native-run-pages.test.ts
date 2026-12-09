import { TestDevice } from "@effect/ui-native/testing"
import { Router, RouterStack } from "effect/ui"
import { Locator, Play, TestHost } from "effect/ui/testing"
import { Effect, Layer } from "effect"
import { afterEach, describe, expect, it, vi } from "vitest"
import { AutomationBuilderNative } from "../../src/templates/automation-builder/native/App.ts"
import { WorkflowRoute } from "../../src/templates/automation-builder/routes.ts"
import { SampleLatency } from "../../src/templates/shared/sample.ts"
import { role } from "./native.ts"

// Every workflow's runs on a phone, in the size case (10,000 runs of one workflow): a page at a
// time, with Show more past it, and a new search starting from its first page.

const layers = Layer.mergeAll(TestHost.layer(), TestDevice.layer("ios"), RouterStack.layer({ routes: WorkflowRoute }), Layer.succeed(SampleLatency, 0))
const rows = (root: Locator.Node) => Locator.elements(root).filter((n) => String(n.props?.testID ?? "").startsWith("run-row-")).length
const press = { x: 0, y: 0 }

afterEach(() => vi.unstubAllGlobals())

describe("run history on native, 10,000 runs", () => {
	it("draws 60, then 60 more for each Show more, and starts a new search from the first page", () =>
		Effect.gen(function* () {
			vi.stubGlobal("location", { search: "?fixture=huge" })
			yield* (yield* Router.Router).navigate("/history")
			const play = yield* Play.make(AutomationBuilderNative, RouterStack.props(WorkflowRoute))
			yield* play.expect(role("button", { name: "Show 60 more" })).toExist()
			expect(rows(play.root.container)).toBe(60)
			yield* play.fire(role("button", { name: "Show 60 more" }), "press", press)
			yield* play.expect(Locator.testId("run-search")).toExist()
			expect(rows(play.root.container)).toBe(120)
			yield* play.fire(Locator.testId("run-search"), "input", { value: "row" })
			yield* play.expect(role("button", { name: "Show 60 more" })).toExist()
			expect(rows(play.root.container)).toBe(60)
		}).pipe(Effect.scoped, Effect.provide(layers), (effect) => effect as Effect.Effect<void, unknown>, Effect.runPromise))
})
