import { TestDevice } from "@effect/ui-native/testing"
import { Router, RouterStack } from "effect/ui"
import { Locator, Play, TestHost } from "effect/ui/testing"
import { Effect, Layer } from "effect"
import { describe, expect, it } from "vitest"
import { BotConsoleNative } from "../../src/templates/bot-console/native/App.ts"
import { BotsRoute } from "../../src/templates/bot-console/routes.ts"
import { SampleLatency } from "../../src/templates/shared/sample.ts"
import { headedBar } from "./native.ts"

// A routine or a kept page heads itself: the bar names it only once its own title scrolls under.

const layers = Layer.mergeAll(TestHost.layer(), TestDevice.layer("ios"), RouterStack.layer({ routes: BotsRoute }), Layer.succeed(SampleLatency, 0))
const run = (effect: Effect.Effect<void, unknown, Layer.Success<typeof layers> | import("effect").Scope.Scope>) =>
	effect.pipe(Effect.scoped, Effect.provide(layers), (e) => e as Effect.Effect<void, unknown>, Effect.runPromise)
const onAndroid = Layer.mergeAll(TestHost.layer(), TestDevice.layer("android"), RouterStack.layer({ routes: BotsRoute }), Layer.succeed(SampleLatency, 0))
const runAndroid = (effect: Effect.Effect<void, unknown, Layer.Success<typeof onAndroid> | import("effect").Scope.Scope>) =>
	effect.pipe(Effect.scoped, Effect.provide(onAndroid), (e) => e as Effect.Effect<void, unknown>, Effect.runPromise)

describe("records that head themselves on native", () => {
	it("names a routine in the bar once its own title scrolls under it", () =>
		run(Effect.gen(function* () {
			yield* (yield* Router.Router).navigate("/bots/sol/routines/briefing")
			const play = yield* Play.make(BotConsoleNative, RouterStack.props(BotsRoute))
			yield* play.expect(Locator.text("Morning briefing")).toExist()
			const bar = headedBar(play.root)
			expect(bar?.title).toBe("Morning briefing")
			expect(bar?.past).toBeGreaterThan(30)
		})))

	it("names a kept page in the bar once its own title scrolls under it", () =>
		run(Effect.gen(function* () {
			yield* (yield* Router.Router).navigate("/pages/support-week")
			const play = yield* Play.make(BotConsoleNative, RouterStack.props(BotsRoute))
			yield* play.expect(Locator.text("Support this week")).toExist()
			expect(headedBar(play.root)?.title).toBe("Support this week")
		})))

	// Android's bar always showed the title, so the page read it twice: in the bar and as its heading
	it("on Android too, names a kept page in the bar only once its own title scrolls under it", () =>
		runAndroid(Effect.gen(function* () {
			yield* (yield* Router.Router).navigate("/pages/support-week")
			const play = yield* Play.make(BotConsoleNative, RouterStack.props(BotsRoute))
			yield* play.expect(Locator.text("Support this week")).toExist()
			expect(headedBar(play.root)?.title).toBe("Support this week")
		})))

	// the composer sat over the tab bar: two bars of chrome under the chat on a phone
	it("gives the tab bar's room to a bot's composer on a phone", () =>
		run(Effect.gen(function* () {
			const play = yield* Play.make(BotConsoleNative, RouterStack.props(BotsRoute))
			const tabs = Locator.make("tab bar", (root) => Locator.elements(root).filter((n) => n.props?.role === "tablist" && n.props?.accessibilityLabel === undefined))
			yield* play.expect(Locator.text("Needs input · 4")).toExist()
			const before = Locator.all(play.root.container, tabs).length
			expect(before).toBeGreaterThan(0)
			yield* (yield* Router.Router).navigate("/bots/sol")
			yield* play.expect(Locator.testId("composer-field")).toExist()
			expect(Locator.all(play.root.container, tabs).length).toBe(before - 1)
		})))
})
