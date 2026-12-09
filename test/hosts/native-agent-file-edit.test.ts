import { TestDevice } from "@effect/ui-native/testing"
import { Router, RouterStack } from "effect/ui"
import { Locator, Play, TestHost } from "effect/ui/testing"
import { Effect, Layer } from "effect"
import { describe, expect, it } from "vitest"
import { AgentStudioNative } from "../../src/templates/agent-studio/native/App.ts"
import { StudioRoute } from "../../src/templates/agent-studio/routes.ts"
import { SampleLatency } from "../../src/templates/shared/sample.ts"

// A changed file on a phone: opened from the review where its change starts, edited and committed.

const layers = Layer.mergeAll(TestHost.layer(), TestDevice.layer("ios"), RouterStack.layer({ routes: StudioRoute }), Layer.succeed(SampleLatency, 0))
const press = { x: 0, y: 0 }

describe("a workspace's file on native", () => {
	it("opens a changed file from the review, edits it and commits it", () =>
		Effect.gen(function* () {
			yield* (yield* Router.Router).navigate("/w/webhook-retries?pane=changes")
			const play = yield* Play.make(AgentStudioNative, RouterStack.props(StudioRoute))
			yield* play.fire(Locator.testId("open-src/config.ts"), "press", press)
			yield* play.expect(Locator.testId("file-back")).toExist()
			// shared through the device's sheet, to Files or anywhere; not while it's being edited
			yield* play.expect(Locator.testId("file-share")).toExist()
			yield* play.fire(Locator.testId("file-edit"), "press", press)
			yield* play.expect(Locator.testId("file-share")).toBeAbsent()
			const text = String(play.root.get(Locator.testId("file-text")).props?.value ?? "")
			yield* play.fire(Locator.testId("file-text"), "input", { value: `${text}// tuned\n` })
			yield* play.fire(Locator.testId("file-commit"), "press", press)
			yield* play.expect(Locator.testId("file-edit")).toExist()
			expect(Locator.textOf(play.root.container)).toContain("// tuned")
			yield* play.fire(Locator.testId("file-back"), "press", press)
			yield* play.expect(Locator.testId("file-back")).toBeAbsent()
		}).pipe(Effect.scoped, Effect.provide(layers), (effect) => effect as Effect.Effect<void, unknown>, Effect.runPromise))
})
