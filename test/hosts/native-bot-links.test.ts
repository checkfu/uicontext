import { TestDevice } from "@effect/ui-native/testing"
import { Router, RouterStack } from "effect/ui"
import { Locator, Play, TestHost } from "effect/ui/testing"
import { Effect, Layer } from "effect"
import { describe, it } from "vitest"
import { BotConsoleNative } from "../../src/templates/bot-console/native/App.ts"
import { BotsRoute } from "../../src/templates/bot-console/routes.ts"
import { SampleLatency } from "../../src/templates/shared/sample.ts"

// A reply's links on a phone: a live card for each thing the person may read, none for the rest.

const layers = Layer.mergeAll(TestHost.layer(), TestDevice.layer("ios"), RouterStack.layer({ routes: BotsRoute }), Layer.succeed(SampleLatency, 0))
const link = (name: string) => Locator.make(name, (root) => Locator.elements(root).filter((n) => n.props?.role === "link" && n.props?.accessibilityLabel === name))

describe("links in a bot's reply on native", () => {
	it("shows a card with where each linked thing stands", () =>
		Effect.gen(function* () {
			yield* (yield* Router.Router).navigate("/bots/juno")
			const play = yield* Play.make(BotConsoleNative, RouterStack.props(BotsRoute))
			yield* play.expect(link("NF-212 Label proofs for the holiday blend, Issue tracker, In review")).toExist()
			yield* play.expect(link("#4127 Bag arrived split, Help desk, Open")).toExist()
			yield* play.expect(link("Weekly plan, Docs")).toExist()
			// the address in the reply's words is a link too
			const inText = Locator.make("address in text", (root) => Locator.elements(root).filter((n) => n.props?.role === "link" && Locator.textOf(n) === "https://tracker.northfield.example/issues/NF-212"))
			yield* play.expect(inText).toExist()
		}).pipe(Effect.scoped, Effect.provide(layers), (effect) => effect as Effect.Effect<void, unknown>, Effect.runPromise))
})
