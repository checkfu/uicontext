import * as NativeApp from "@effect/ui-native/NativeApp"
import * as NativeRouter from "@effect/ui-native/NativeRouter"
import { RouterStack } from "effect/ui"
import { Layer } from "effect"
import { DesignRoute } from "../routes.ts"
import { DesignToolNative } from "./App.ts"

// The phone's entry: the file viewer on a native Router, with Android's Back and `design://` links.
// Point your app's index.js at it in place of the starter screen.

NativeApp.register(
	NativeApp.mount(DesignToolNative, RouterStack.props(DesignRoute)).pipe(
		Layer.provide(NativeRouter.layer({ routes: DesignRoute, prefixes: ["design://"] })),
	),
)
