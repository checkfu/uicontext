import { TestDevice } from "@effect/ui-native/testing"
import { Router, RouterStack } from "effect/ui"
import { Locator, Play, TestHost } from "effect/ui/testing"
import { Effect, Layer } from "effect"
import { describe, it } from "vitest"
import { BotConsoleNative } from "../../src/templates/bot-console/native/App.ts"
import { BotsRoute } from "../../src/templates/bot-console/routes.ts"
import { SampleLatency } from "../../src/templates/shared/sample.ts"

// The workspace on a phone: an owner sees what members may do, and anyone shares the activity log they can see.

const layers = Layer.mergeAll(TestHost.layer(), TestDevice.layer("ios"), RouterStack.layer({ routes: BotsRoute }), Layer.succeed(SampleLatency, 0))

describe("bots policy and activity on native", () => {
	it("lists what members may do with bots", () =>
		Effect.gen(function* () {
			yield* (yield* Router.Router).navigate("/settings/policy")
			const play = yield* Play.make(BotConsoleNative, RouterStack.props(BotsRoute))
			yield* play.expect(Locator.text("Members may create bots")).toExist()
			yield* play.expect(Locator.text("Who may share a bot with the team")).toExist()
			yield* play.expect(Locator.text("What members may do with bots. Owners and admins aren't held to it.")).toExist()
		}).pipe(Effect.scoped, Effect.provide(layers), (effect) => effect as Effect.Effect<void, unknown>, Effect.runPromise))

	it("shares the activity log as CSV", () =>
		Effect.gen(function* () {
			yield* (yield* Router.Router).navigate("/activity")
			const play = yield* Play.make(BotConsoleNative, RouterStack.props(BotsRoute))
			yield* play.expect(Locator.testId("activity-share")).toExist()
		}).pipe(Effect.scoped, Effect.provide(layers), (effect) => effect as Effect.Effect<void, unknown>, Effect.runPromise))
})
