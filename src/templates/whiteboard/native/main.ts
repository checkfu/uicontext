import * as NativeApp from "@effect/ui-native/NativeApp"
import * as NativeRouter from "@effect/ui-native/NativeRouter"
import { RouterStack } from "effect/ui"
import { Layer } from "effect"
import { BoardRoute } from "../routes.ts"
import { WhiteboardNative } from "./App.ts"

// The phone's entry: the boards on a native Router, with Android's Back and `whiteboard://` links.
// Point your app's index.js at it in place of the starter screen.

NativeApp.register(
	NativeApp.mount(WhiteboardNative, RouterStack.props(BoardRoute)).pipe(
		Layer.provide(NativeRouter.layer({ routes: BoardRoute, prefixes: ["whiteboard://"] })),
	),
)
