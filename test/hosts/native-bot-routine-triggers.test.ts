import { TestDevice } from "@effect/ui-native/testing"
import { Router, RouterStack } from "effect/ui"
import { Locator, Play, TestHost } from "effect/ui/testing"
import { Effect, Layer } from "effect"
import { describe, expect, it } from "vitest"
import { BotConsoleNative } from "../../src/templates/bot-console/native/App.ts"
import { BotsRoute } from "../../src/templates/bot-console/routes.ts"
import { SampleLatency } from "../../src/templates/shared/sample.ts"

// What starts a routine besides its schedule, on a phone: its webhook and an app's events, each
// key or secret shown once; replacing one asks first.

const layers = Layer.mergeAll(TestHost.layer(), TestDevice.layer("ios"), RouterStack.layer({ routes: BotsRoute }), Layer.succeed(SampleLatency, 0))
const press = { x: 0, y: 0 }
const button = (name: string) => Locator.make(name, (root) => Locator.elements(root).filter((n) => n.props?.role === "button" && n.props?.accessibilityLabel === name))

describe("a routine's triggers on native", () => {
	it("adds a webhook, then has an issue tracker's events run it, showing each secret once", () =>
		Effect.gen(function* () {
			yield* (yield* Router.Router).navigate("/bots/sol/routines/briefing")
			const play = yield* Play.make(BotConsoleNative, RouterStack.props(BotsRoute))
			yield* play.expect(Locator.testId("routine-triggers")).toExist()
			yield* play.fire(Locator.testId("webhook-add"), "press", press)
			yield* play.expect(Locator.text("Webhook key")).toExist()
			expect(Locator.textOf(play.root.container)).toMatch(/whk_[0-9a-f]{8}/u)
			yield* play.fire(Locator.testId("shown-done"), "press", press)
			expect(Locator.textOf(play.root.container)).not.toMatch(/whk_/u)
			// a new key asks first
			yield* play.fire(Locator.testId("webhook-rotate"), "press", press)
			yield* play.expect(Locator.text("Make a new key?")).toExist()
			yield* play.fire(button("Run on app events"), "press", press)
			yield* play.fire(Locator.text("Issue tracker"), "press", press)
			yield* play.expect(Locator.text("Signing secret")).toExist()
			expect(Locator.textOf(play.root.container)).toMatch(/whsec_/u)
			expect(Locator.textOf(play.root.container)).toContain("Runs when an issue is filed or changes in Issue tracker.")
		}).pipe(Effect.scoped, Effect.provide(layers), (effect) => effect as Effect.Effect<void, unknown>, Effect.runPromise))

	it("an edit puts Discard and Save in the bar; Save keeps it and they go", () =>
		Effect.gen(function* () {
			yield* (yield* Router.Router).navigate("/bots/sol/routines/briefing")
			const play = yield* Play.make(BotConsoleNative, RouterStack.props(BotsRoute))
			yield* play.expect(Locator.testId("routine-triggers")).toExist()
			yield* play.expect(button("Save")).toBeAbsent()
			yield* play.fire(Locator.testId("routine-name"), "input", { value: "Evening briefing" })
			// in the bar, over the page, not in it
			const page = Locator.make("the page", (root) => Locator.elements(root).filter((n) => n.props?.role === "main"))
			yield* play.expect(button("Save")).toExist()
			yield* play.expect(button("Save").pipe(Locator.inside(page))).toBeAbsent()
			yield* play.fire(button("Discard"), "press", press)
			yield* play.expect(button("Save")).toBeAbsent()
			yield* play.fire(Locator.testId("routine-name"), "input", { value: "Evening briefing" })
			yield* play.fire(button("Save"), "press", press)
			yield* play.expect(button("Save")).toBeAbsent()
			yield* play.expect(button("Discard")).toBeAbsent()
			expect(Locator.textOf(play.root.container)).toContain("Evening briefing")
		}).pipe(Effect.scoped, Effect.provide(layers), (effect) => effect as Effect.Effect<void, unknown>, Effect.runPromise))
})
