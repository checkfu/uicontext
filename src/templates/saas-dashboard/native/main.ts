import "../../../native/polyfills.ts"
import * as AppState from "@effect/ui-native/kit/AppState"
import * as NativeApp from "@effect/ui-native/NativeApp"
import * as NativeRouter from "@effect/ui-native/NativeRouter"
import { RouterStack } from "effect/ui"
import { Layer } from "effect"
import { DashboardRoute } from "../routes.ts"
import { DashboardNative } from "./App.ts"

// The phone's entry: the app on a native Router, with Android's Back and `tallyhawk://` links.
// Queries refetch what's stale when the app comes back to the foreground. Point your app's
// index.js at it in place of the starter screen.

NativeApp.register(
	NativeApp.mount(DashboardNative, RouterStack.props(DashboardRoute)).pipe(
		Layer.provide(Layer.merge(NativeRouter.layer({ routes: DashboardRoute, prefixes: ["tallyhawk://"] }), AppState.layerVisibility)),
	),
)
