import { TestDevice } from "@effect/ui-native/testing"
import { Router, RouterStack } from "effect/ui"
import { Locator, Play, TestHost } from "effect/ui/testing"
import { Effect, Layer } from "effect"
import { describe, it } from "vitest"
import { BotConsoleNative } from "../../src/templates/bot-console/native/App.ts"
import { BotsRoute } from "../../src/templates/bot-console/routes.ts"
import { SampleLatency } from "../../src/templates/shared/sample.ts"
import { role } from "./native.ts"

// The workspace on a phone: an owner sees what members may do, anyone shares the activity log they can see, and
// a bot's channels show what came of its team chat threads.

const layers = Layer.mergeAll(TestHost.layer(), TestDevice.layer("ios"), RouterStack.layer({ routes: BotsRoute }), Layer.succeed(SampleLatency, 0))

describe("bots policy and activity on native", () => {
	it("lists what members may do with bots", () =>
		Effect.gen(function* () {
			yield* (yield* Router.Router).navigate("/settings/policy")
			const play = yield* Play.make(BotConsoleNative, RouterStack.props(BotsRoute))
			yield* play.expect(Locator.text("Members may create bots")).toExist()
			yield* play.expect(Locator.text("Who may share a bot with the team")).toExist()
			yield* play.expect(Locator.text("What members may do with bots. Owners and admins aren't held to it.")).toExist()
			// the bar names the screen, not the first tab
			yield* play.expect(role("heading", { name: "Policy" })).toExist()
			yield* play.expect(role("heading", { name: "Today" })).toBeAbsent()
		}).pipe(Effect.scoped, Effect.provide(layers), (effect) => effect as Effect.Effect<void, unknown>, Effect.runPromise))

	it("titles Members, which draws its large title in what it scrolls", () =>
		Effect.gen(function* () {
			yield* (yield* Router.Router).navigate("/members")
			const play = yield* Play.make(BotConsoleNative, RouterStack.props(BotsRoute))
			yield* play.expect(Locator.text("Owners and admins manage who’s in.")).toExist()
			yield* play.expect(role("heading", { name: "Members" })).toExist()
		}).pipe(Effect.scoped, Effect.provide(layers), (effect) => effect as Effect.Effect<void, unknown>, Effect.runPromise))

	it("shows Otto's team chat threads: the app's post ran with nobody to ask, Tomás's waits on him", () =>
		Effect.gen(function* () {
			yield* (yield* Router.Router).navigate("/bots/otto/channels")
			const play = yield* Play.make(BotConsoleNative, RouterStack.props(BotsRoute))
			yield* play.expect(Locator.text("Lately in team chat")).toExist()
			yield* play.expect(Locator.testId("thread-thread-huila")).toHaveText("Ran with nobody to ask")
			yield* play.expect(Locator.testId("thread-thread-decaf")).toHaveText("Waiting on Tomás Lind")
			// a tap opens the thread: the post, Otto's reply, the order and why it ran
			yield* play.fire(Locator.testId("open-thread-huila"), "press", { x: 0, y: 0 })
			yield* play.expect(Locator.testId("thread-post")).toExist()
			yield* play.expect(Locator.text("Ordered 5 bags of Colombia Huila from Halden Imports: 300 kg, $2,970.00, arriving Friday.")).toExist()
			yield* play.expect(Locator.text("Order 5 bags of Colombia Huila")).toExist()
		}).pipe(Effect.scoped, Effect.provide(layers), (effect) => effect as Effect.Effect<void, unknown>, Effect.runPromise))

	it("shares the activity log as CSV", () =>
		Effect.gen(function* () {
			yield* (yield* Router.Router).navigate("/activity")
			const play = yield* Play.make(BotConsoleNative, RouterStack.props(BotsRoute))
			yield* play.expect(Locator.testId("activity-share")).toExist()
		}).pipe(Effect.scoped, Effect.provide(layers), (effect) => effect as Effect.Effect<void, unknown>, Effect.runPromise))
})
