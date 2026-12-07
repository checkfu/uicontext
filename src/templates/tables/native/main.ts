import * as NativeApp from "@effect/ui-native/NativeApp"
import * as NativeRouter from "@effect/ui-native/NativeRouter"
import { RouterStack } from "effect/ui"
import { Layer } from "effect"
import { TablesRoute } from "../routes.ts"
import { TablesNative } from "./App.ts"

// The phone's entry: the app on a native Router, with Android's Back and `fieldnotes://` links. Point
// your app's index.js at it in place of the starter screen.

NativeApp.register(
	NativeApp.mount(TablesNative, RouterStack.props(TablesRoute)).pipe(
		Layer.provide(NativeRouter.layer({ routes: TablesRoute, prefixes: ["fieldnotes://"] })),
	),
)
