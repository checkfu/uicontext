import * as NativeApp from "@effect/ui-native/NativeApp"
import * as NativeRouter from "@effect/ui-native/NativeRouter"
import { RouterStack } from "effect/ui"
import { Layer } from "effect"
import { TeamAssistantRoute } from "../routes.ts"
import { TeamAssistantNative } from "./App.ts"

// The phone's entry: the app on a native Router, with Android's Back and `commons://` links. Point
// your app's index.js at it in place of the starter screen.

NativeApp.register(
	NativeApp.mount(TeamAssistantNative, RouterStack.props(TeamAssistantRoute)).pipe(
		Layer.provide(NativeRouter.layer({ routes: TeamAssistantRoute, prefixes: ["commons://"] })),
	),
)
