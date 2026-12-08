import "../../../native/polyfills.ts"
import * as Native from "@effect/ui-native/Native"
import * as AppState from "@effect/ui-native/kit/AppState"
import * as NativeApp from "@effect/ui-native/NativeApp"
import * as NativeRouter from "@effect/ui-native/NativeRouter"
import { RouterStack } from "effect/ui"
import { Layer, Schema } from "effect"
import { LayoutProvider } from "../../../native/Layout.ts"
import { ThemeProvider } from "../../../native/Theme.ts"
import { AiChatRoute } from "../routes.ts"
import { AiChatNative } from "./App.ts"

// The phone entry: the AI chat in the theme, on NativeRouter, so `aichat://c/<id>` opens that chat
// and Android's Back leaves the app. Queries refetch what's stale when the app comes back to the
// foreground. Import this from the app's index.js in place of the starter screen.

const Root = Native.component({
	name: "AiChatRoot",
	props: Schema.Struct({ stack: RouterStack.Stack(AiChatRoute) }),
	model: Schema.Struct({}),
	message: Schema.Never,
}).make({
	init: () => ({}),
	update: ($) => $.model,
	view: (h) => ThemeProvider(h, { view: () => LayoutProvider(h, { view: () => AiChatNative(h, { key: "app", props: { stack: h.props.stack } }) }) }),
})

NativeApp.register(
	NativeApp.mount(Root, RouterStack.props(AiChatRoute)).pipe(
		Layer.provide(Layer.merge(NativeRouter.layer({ routes: AiChatRoute, prefixes: ["aichat://"] }), AppState.layerVisibility)),
	),
)
