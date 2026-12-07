import { Stack } from "@effect/ui-native/kit/Stack"
import * as Native from "@effect/ui-native/Native"
import { Command, Component, Router, RouterStack, UiSchema } from "effect/ui"
import { Layer, Option, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { localeSource } from "../../../locale/key.ts"
import { AppFrame, type FrameSection } from "../../../native/AppFrame.ts"
import { Button } from "../../../native/Button.ts"
import { Icon } from "../../../native/Icon.ts"
import { EmptyState } from "../../../native/EmptyState.ts"
import { themeSource } from "../../../native/Theme.ts"
import { topOf } from "../../../layout/stack.ts"
import { clock, sampleNow } from "../../shared/clock.ts"
import { GetConversation } from "../queries/GetConversation.ts"
import { GetSettings } from "../queries/GetSettings.ts"
import { ListChats } from "../queries/ListChats.ts"
import { AiChatRoute, chatHref, homeHref } from "../routes.ts"
import { ChatsLive } from "../services/Chats.ts"
import { AskAssistant, ChatScreen, RefreshChats } from "./screens/ChatScreen.ts"
import { screenTransition } from "../../../native/Layout.ts"

// The AI chat on a phone, over the browser's routes, queries and service. A new chat fills the
// screen; the drawer lists the chats, pinned first, with New chat on top. It owns the `Chats`
// service's lifetime, so the drawer and the chat share one account. main.ts mounts it under
// NativeRouter; a test mounts it under the same router on a fake device.

export const AiChatNativeMessage = UiSchema.TaggedEnum({
	Navigated: { navigation: RouterStack.Navigation(AiChatRoute) },
	ChangedDrawer: { open: Schema.Boolean },
	Opened: { href: Schema.String },
	PressedNewChat: {},
	Ticked: { now: Schema.String },
})

// when the app started, so a new chat's id differs from the last run's
const started = Date.now().toString(36)

/** A new chat's id: unique in this run, and in the account once its first message is sent. */
const freshId = (n: number) => `chat-${started}-${n}`

const RECENT = 30

const AiChatNativeNoDeps = Native.component({
	name: "AiChatNative",
	props: Schema.Struct({ stack: RouterStack.Stack(AiChatRoute) }),
	model: Schema.Struct({ stack: RouterStack.Stack(AiChatRoute), drawer: Schema.Boolean, now: Schema.String, fresh: Schema.Number }),
	message: AiChatNativeMessage,
	reads: { theme: themeSource, locale: localeSource },
	queries: { list: { query: ListChats, args: () => ({}) } },
}).make({
	init: ($) => ({ stack: $.props.stack, drawer: false, now: sampleNow, fresh: 0 }),
	update: {
		Navigated: ($, { navigation }) => $.evolve({ stack: (stack) => RouterStack.follow(AiChatRoute, stack, navigation), drawer: () => false }),
		ChangedDrawer: ($, { open }) => $.evolve({ drawer: () => open }),
		// the drawer swaps the chat on screen; there's nothing to go back to
		Opened: ($, { href }) =>
			Option.match(AiChatRoute.parse(href), {
				onNone: () => $.model,
				onSome: (route) => $.run(Router.replace(AiChatRoute, route).pipe(Command.asNoop)),
			}),
		PressedNewChat: ($) => {
			const top = $.model.stack[$.model.stack.length - 1]!.route
			const next = $.evolve({ fresh: (n) => n + 1, drawer: () => false })
			return top._tag === "Home" ? next : next.run(Router.replace(AiChatRoute, AiChatRoute.Home()).pipe(Command.asNoop))
		},
		Ticked: ($, { now }) => $.evolve({ now: () => now }),
	},
	subscriptions: ({ model }) => [
		RouterStack.subscription(AiChatRoute, model.stack, (navigation) => AiChatNativeMessage.Navigated({ navigation })),
		clock((now) => AiChatNativeMessage.Ticked({ now })),
	],
	view: (h, model) => {
		const list = AsyncResult.isSuccess(h.queries.list) ? h.queries.list.value : undefined
		const chats = list?.conversations ?? []
		const pinned = chats.filter((c) => c.pinned === true)
		const recent = chats.filter((c) => c.pinned !== true).slice(0, RECENT)
		const link = (c: (typeof chats)[number]) => ({ id: c.id, label: c.title, href: chatHref(c.id), icon: "chat" as const })
		const sections: ReadonlyArray<FrameSection> = [
			...(pinned.length === 0 ? [] : [{ label: "Pinned", items: pinned.map(link) }]),
			...(recent.length === 0 ? [] : [{ label: "Recent", items: recent.map(link) }]),
		]
		const top = topOf(model.stack)
		const title = AiChatRoute.match(top, {
			Home: () => "New chat",
			Project: () => "New chat",
			Chat: ({ params }) => chats.find((c) => c.id === params.id)?.title ?? "Chat",
			NotFound: () => "Not found",
		})
		return AppFrame(h, {
			app: { name: "Chat", mark: "C", href: homeHref() },
			sections,
			current: top._tag === "Chat" ? top.params.id : undefined,
			title,
			sidebarTop: Button(h, { label: "New chat", tone: "accent", onPress: AiChatNativeMessage.PressedNewChat() }),
			actions: Button(h, { label: "New chat", iconOnly: true, emphasis: "ghost", icon: Icon(h, "pencil", 20), onPress: AiChatNativeMessage.PressedNewChat() }),
			drawer: { open: model.drawer, onOpenChange: (open) => AiChatNativeMessage.ChangedDrawer({ open }) },
			navigate: (href) => AiChatNativeMessage.Opened({ href }),
			main: Stack(h, {
				transition: screenTransition(h),
				entries: model.stack,
				screen: (s, { route }) =>
					AiChatRoute.match(route, {
						Home: () => ChatScreen(s, { key: freshId(model.fresh), props: { id: freshId(model.fresh), fresh: true, now: model.now } }),
						Project: () => ChatScreen(s, { key: freshId(model.fresh), props: { id: freshId(model.fresh), fresh: true, now: model.now } }),
						Chat: ({ params }) => ChatScreen(s, { key: params.id, props: { id: params.id, fresh: false, now: model.now } }),
						NotFound: () =>
							s.view.style({ flex: 1, justifyContent: "center" }).children(EmptyState(s, { title: "Nothing here", hint: "This link doesn't open a chat.", headingLevel: 2 })),
					}),
			}),
		})
	},
})

export const AiChatNative = AiChatNativeNoDeps.pipe(
	Component.provide(
		Layer.mergeAll(ListChats.layer, GetConversation.layer, GetSettings.layer, AskAssistant.layer, RefreshChats.layer).pipe(Layer.provideMerge(ChatsLive)),
	),
)
