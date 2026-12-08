import "../../../native/polyfills.ts"
import * as AppState from "@effect/ui-native/kit/AppState"
import * as NativeApp from "@effect/ui-native/NativeApp"
import * as NativeRouter from "@effect/ui-native/NativeRouter"
import { RouterStack } from "effect/ui"
import { Layer } from "effect"
import { IssueTrackerRoute } from "../routes.ts"
import { IssueTrackerNative } from "./App.ts"

// The phone's entry: the app on a native Router, with Android's Back and `northstar://` links.
// Queries refetch what's stale when the app comes back to the foreground. Point your app's
// index.js at it in place of the starter screen.

NativeApp.register(
	NativeApp.mount(IssueTrackerNative, RouterStack.props(IssueTrackerRoute)).pipe(
		Layer.provide(Layer.merge(NativeRouter.layer({ routes: IssueTrackerRoute, prefixes: ["northstar://"] }), AppState.layerVisibility)),
	),
)
