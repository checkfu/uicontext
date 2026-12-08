import * as NativeRouter from "@effect/ui-native/NativeRouter"
import { TestDevice } from "@effect/ui-native/testing"
import { type Route, Router, RouterStack } from "effect/ui"
import { Locator, Play, TestHost } from "effect/ui/testing"
import { Effect, Layer, type Scope } from "effect"
import { describe, it } from "vitest"
import { AgentStudioNative } from "../../src/templates/agent-studio/native/App.ts"
import { StudioRoute } from "../../src/templates/agent-studio/routes.ts"
import { BotConsoleNative } from "../../src/templates/bot-console/native/App.ts"
import { BotsRoute } from "../../src/templates/bot-console/routes.ts"
import { SampleLatency } from "../../src/templates/shared/sample.ts"
import { TeamChatNative } from "../../src/templates/team-chat/native/App.ts"
import { TeamChatRoute } from "../../src/templates/team-chat/routes.ts"
import { styleOf } from "./native.ts"

// The software keyboard over a chat on a phone: the composer rises above it, so what's typed stays
// in sight. The page above the tab bar ends 760 points down a screen 844 tall; a keyboard 300 tall
// starts at 544, so whatever holds the composer pads its foot by the 216 points the keyboard covers.

const screen = { width: 390, height: 844 }
const page = { x: 0, y: 0, width: 390, height: 760 }
const KEYBOARD = 300
const covered = page.y + page.height - (screen.height - KEYBOARD)

const field = Locator.testId("composer-field")
// a view holding the composer, padded clear of the keyboard
const raised = Locator.make(`padded ${covered} at its foot`, (root) => Locator.elements(root).filter((n) => styleOf(n).paddingBottom === covered))

type Env = Scope.Scope | TestHost.TestHost | Router.Services | TestDevice.TestDevice

const keyboardOver = <A>(App: A, routes: Route.AnyUnion, path: string) =>
	Effect.gen(function* () {
		yield* (yield* Router.Router).navigate(path, { replace: true })
		const play = yield* Play.make(App as never, RouterStack.props(routes as never))
		yield* play.expect(field).toExist()
		yield* play.expect(field.pipe(Locator.inside(raised))).toBeAbsent()
		const device = yield* TestDevice.TestDevice
		device.resize(screen)
		device.setMeasure(() => page)
		device.showKeyboard(KEYBOARD)
		yield* play.expect(field.pipe(Locator.inside(raised))).toExist()
		device.hideKeyboard()
		yield* play.expect(field.pipe(Locator.inside(raised))).toBeAbsent()
	}).pipe(
		// an app's screens may need something the types can't see, so it reads as needing `unknown`
		(effect) => effect as Effect.Effect<void, unknown, Env>,
		Effect.scoped,
		Effect.provide(
			Layer.mergeAll(NativeRouter.layer({ routes }), Layer.succeed(SampleLatency, 0)).pipe(
				Layer.provideMerge(Layer.mergeAll(TestHost.layer(), TestDevice.layer("ios"))),
			),
		),
		Effect.runPromise,
	)

describe("a chat's composer above the keyboard", () => {
	it("team chat: a channel", () => keyboardOver(TeamChatNative, TeamChatRoute, "/c/design-crit"))
	it("coding agents: a workspace's chat", () => keyboardOver(AgentStudioNative, StudioRoute, "/w/dark-mode"))
	it("bots: a bot's chat", () => keyboardOver(BotConsoleNative, BotsRoute, "/bots/mae"))
})
