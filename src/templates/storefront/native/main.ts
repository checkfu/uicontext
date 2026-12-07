import * as NativeApp from "@effect/ui-native/NativeApp"
import * as NativeRouter from "@effect/ui-native/NativeRouter"
import { RouterStack } from "effect/ui"
import { Layer } from "effect"
import { StoreRoute } from "../routes.ts"
import { StorefrontNative } from "./App.ts"

// The phone's entry: the shop on a native Router, with Android's Back and `fernwood://` links. Point
// your app's index.js at it in place of the starter screen.

NativeApp.register(
	NativeApp.mount(StorefrontNative, RouterStack.props(StoreRoute)).pipe(
		Layer.provide(NativeRouter.layer({ routes: StoreRoute, prefixes: ["fernwood://"] })),
	),
)
