import * as NativeApp from "@effect/ui-native/NativeApp"
import * as NativeRouter from "@effect/ui-native/NativeRouter"
import { RouterStack } from "effect/ui"
import { Layer } from "effect"
import { BotsRoute } from "../routes.ts"
import { BotConsoleNative } from "./App.ts"

// The phone's entry: the app on a native Router, with Android's Back and `bots://` links. Point your
// app's index.js at it in place of the starter screen.

NativeApp.register(
	NativeApp.mount(BotConsoleNative, RouterStack.props(BotsRoute)).pipe(
		Layer.provide(NativeRouter.layer({ routes: BotsRoute, prefixes: ["bots://"] })),
	),
)
