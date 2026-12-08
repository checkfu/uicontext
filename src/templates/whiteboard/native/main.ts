import "../../../native/polyfills.ts"
import * as AppState from "@effect/ui-native/kit/AppState"
import * as NativeApp from "@effect/ui-native/NativeApp"
import * as NativeRouter from "@effect/ui-native/NativeRouter"
import { RouterStack } from "effect/ui"
import { Layer } from "effect"
import { BoardRoute } from "../routes.ts"
import { WhiteboardNative } from "./App.ts"

// The phone's entry: the boards on a native Router, with Android's Back and `whiteboard://` links.
// Queries refetch what's stale when the app comes back to the foreground. Point your app's
// index.js at it in place of the starter screen.

NativeApp.register(
	NativeApp.mount(WhiteboardNative, RouterStack.props(BoardRoute)).pipe(
		Layer.provide(Layer.merge(NativeRouter.layer({ routes: BoardRoute, prefixes: ["whiteboard://"] }), AppState.layerVisibility)),
	),
)
