import "../../../native/polyfills.ts"
import * as Native from "@effect/ui-native/Native"
import * as AppState from "@effect/ui-native/kit/AppState"
import * as NativeApp from "@effect/ui-native/NativeApp"
import * as NativeRouter from "@effect/ui-native/NativeRouter"
import { RouterStack } from "effect/ui"
import { Layer, Schema } from "effect"
import { LayoutProvider } from "../../../native/Layout.ts"
import { ThemeProvider } from "../../../native/Theme.ts"
import { TeamChatRoute } from "../routes.ts"
import { TeamChatNative } from "./App.ts"

// The phone and tablet entry: the team chat in the theme and the window's layout, on NativeRouter, so Android's Back pops a screen
// and a `teamchat://c/design-crit` link opens that conversation. Queries refetch what's stale when
// the app comes back to the foreground. Import this from the app's index.js in place of the
// starter screen.

const Root = Native.component({
	name: "TeamChatRoot",
	props: Schema.Struct({ stack: RouterStack.Stack(TeamChatRoute) }),
	model: Schema.Struct({}),
	message: Schema.Never,
}).make({
	init: () => ({}),
	update: ($) => $.model,
	view: (h) => ThemeProvider(h, { view: () => LayoutProvider(h, { view: () => TeamChatNative(h, { key: "app", props: { stack: h.props.stack } }) }) }),
})

NativeApp.register(
	NativeApp.mount(Root, RouterStack.props(TeamChatRoute)).pipe(
		Layer.provide(Layer.merge(NativeRouter.layer({ routes: TeamChatRoute, prefixes: ["teamchat://"] }), AppState.layerVisibility)),
	),
)
