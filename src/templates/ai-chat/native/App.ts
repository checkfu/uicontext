import { Stack } from "@effect/ui-native/kit/Stack"
import * as Native from "@effect/ui-native/Native"
import { Command, Component, Router, RouterStack, UiSchema } from "effect/ui"
import { Effect, Layer, Option, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { localeSource } from "../../../locale/key.ts"
import { AppFrame, type FrameSection } from "../../../native/AppFrame.ts"
import { Button } from "../../../native/Button.ts"
import { Callout } from "../../../native/Callout.ts"
import { only } from "../../../Emit.ts"
import { ConfirmDialog, Dialog } from "../../../native/Dialog.ts"
import { Menu } from "../../../native/Menu.ts"
import { TextField } from "../../../native/TextField.ts"
import { Icon } from "../../../native/Icon.ts"
import { EmptyState } from "../../../native/EmptyState.ts"
import { themeOf, themeSource } from "../../../native/Theme.ts"
import { topOf } from "../../../layout/stack.ts"
import { clock, sampleNow } from "../../shared/clock.ts"
import { GetConversation } from "../queries/GetConversation.ts"
import { GetSettings } from "../queries/GetSettings.ts"
import { ChatsTag } from "../domain/Chat.ts"
import { ListChats } from "../queries/ListChats.ts"
import { AiChatRoute, chatHref, homeHref } from "../routes.ts"
import { Chats, ChatsLive } from "../services/Chats.ts"
import { ChatEdit, editChat, RestoreChat } from "../writes.ts"
import { showToast, Toaster, ToastProvider } from "../../../native/Toast.ts"
import { AskAssistant, ChangeModel, ChatScreen, RateAnswer, RefreshChats, SaveDefaultModel, SelectVersion } from "./screens/ChatScreen.ts"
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
	/** the open chat's menu: rename, pin, delete */
	PickedChatAction: { action: Schema.String },
	ChangedTitle: { title: Schema.String },
	SavedTitle: {},
	ClosedRename: {},
	ConfirmedDelete: {},
	ClosedDelete: {},
	SettledChange: {},
	FailedChange: {},
	PressedDismissFailure: {},
})

/** Saves a change to a chat in the list, from the open chat's menu. */
export class ChangeChat extends Command.Service<ChangeChat>()("ai-chat/native/ChangeChat", {
	args: { edit: ChatEdit }, success: AiChatNativeMessage, mode: "queue", invalidates: () => [ChatsTag],
}) {
	static readonly layer = this.toLayer(Chats.useSync((chats) => ({ edit }) =>
		editChat(chats, edit).pipe(Effect.match({ onSuccess: () => AiChatNativeMessage.SettledChange(), onFailure: () => AiChatNativeMessage.FailedChange() }))))
}

// when the app started, so a new chat's id differs from the last run's
const started = Date.now().toString(36)

/** A new chat's id: unique in this run, and in the account once its first message is sent. */
const freshId = (n: number) => `chat-${started}-${n}`

const RECENT = 30

/** The chat on screen, from the list. */
const openChat = ($: { readonly model: { readonly stack: RouterStack.Stack<AiChatRoute> }; readonly queries: { readonly list: AsyncResult.AsyncResult<{ readonly conversations: ReadonlyArray<{ readonly id: string; readonly title: string; readonly pinned?: boolean | undefined }> }, unknown> } }) => {
	const top = topOf($.model.stack)
	if (top._tag !== "Chat" || !AsyncResult.isSuccess($.queries.list)) return undefined
	return $.queries.list.value.conversations.find((c) => c.id === top.params.id)
}

const AiChatShell = Native.component({
	name: "AiChatShell",
	props: Schema.Struct({ stack: RouterStack.Stack(AiChatRoute) }),
	model: Schema.Struct({
		stack: RouterStack.Stack(AiChatRoute),
		drawer: Schema.Boolean,
		now: Schema.String,
		fresh: Schema.Number,
		/** the new title being typed for the open chat */
		renaming: Schema.NullOr(Schema.String),
		deleting: Schema.Boolean,
		/** a change to a chat didn't save */
		failed: Schema.Boolean,
	}),
	message: AiChatNativeMessage,
	reads: { theme: themeSource, locale: localeSource },
	queries: { list: { query: ListChats, args: () => ({}) } },
}).make({
	init: ($) => ({ stack: $.props.stack, drawer: false, now: sampleNow, fresh: 0, renaming: null, deleting: false, failed: false }),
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
		PickedChatAction: ($, { action }) => {
			const chat = openChat($)
			if (chat === undefined) return $.model
			switch (action) {
				case "rename": return $.evolve({ renaming: () => chat.title })
				case "pin": return $.run(ChangeChat.make({ edit: { id: chat.id, pinned: chat.pinned !== true } }))
				case "delete": return $.evolve({ deleting: () => true })
				default: return $.model
			}
		},
		ChangedTitle: ($, { title }) => $.evolve({ renaming: () => title }),
		SavedTitle: ($) => {
			const chat = openChat($)
			const title = $.model.renaming?.trim() ?? ""
			if (chat === undefined || title === "") return $.model
			const closed = $.evolve({ renaming: () => null })
			return title === chat.title ? closed : closed.run(ChangeChat.make({ edit: { id: chat.id, title } }))
		},
		ClosedRename: ($) => $.evolve({ renaming: () => null }),
		// the chat goes, and a new one takes the screen
		ConfirmedDelete: ($) => {
			const chat = openChat($)
			if (chat === undefined) return $.evolve({ deleting: () => false })
			return $.evolve({ deleting: () => false, fresh: (n) => n + 1 })
				.send(ToastProvider, showToast({ id: `deleted:${chat.id}`, title: "Chat deleted", description: chat.title, timeout: 8_000 }))
				.run(
					ChangeChat.make({ edit: { id: chat.id, deleted: true } }),
					Router.replace(AiChatRoute, AiChatRoute.Home()).pipe(Command.asNoop),
				)
		},
		ClosedDelete: ($) => $.evolve({ deleting: () => false }),
		SettledChange: ($) => $.model,
		FailedChange: ($) => $.evolve({ failed: () => true }),
		PressedDismissFailure: ($) => $.evolve({ failed: () => false }),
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
		const open = top._tag === "Chat" ? chats.find((c) => c.id === top.params.id) : undefined
		const title = AiChatRoute.match(top, {
			Home: () => "New chat",
			Project: () => "New chat",
			Chat: ({ params }) => chats.find((c) => c.id === params.id)?.title ?? "Chat",
			NotFound: () => "Not found",
		})
		const dialogs = [
			Dialog(h, {
				key: "rename",
				open: model.renaming !== null,
				title: "Rename chat",
				onOpenChange: (o) => (o ? undefined : AiChatNativeMessage.ClosedRename()),
				children: [TextField(h, { key: "title", label: "Name", testID: "chat-title", value: model.renaming ?? "", onChange: (title) => AiChatNativeMessage.ChangedTitle({ title }), onSubmit: AiChatNativeMessage.SavedTitle() })],
				footer: [
					Button(h, { label: "Cancel", emphasis: "ghost", onPress: AiChatNativeMessage.ClosedRename() }).key("cancel"),
					Button(h, { label: "Save", tone: "accent", disabled: (model.renaming ?? "").trim() === "", onPress: AiChatNativeMessage.SavedTitle() }).key("save"),
				],
			}),
			ConfirmDialog(h, {
				key: "delete",
				open: model.deleting,
				title: `Delete “${open?.title ?? "this chat"}”?`,
				description: "The chat and its messages go. You can undo it right after.",
				confirmLabel: "Delete chat",
				onCancel: AiChatNativeMessage.ClosedDelete(),
				onConfirm: AiChatNativeMessage.ConfirmedDelete(),
			}),
		]
		return h.view.style({ flex: 1 }).children(AppFrame(h, {
			app: { name: "Chat", mark: "C", href: homeHref() },
			sections,
			current: top._tag === "Chat" ? top.params.id : undefined,
			title,
			sidebarTop: Button(h, { label: "New chat", tone: "accent", onPress: AiChatNativeMessage.PressedNewChat() }),
			actions: h.view.style({ flexDirection: "row", alignItems: "center" }).children(
				open !== undefined && Menu(h, {
					key: "chat-menu",
					props: {
						label: "Chat options",
						iconOnly: true,
						emphasis: "ghost",
						entries: [
							{ _tag: "Item", value: "rename", label: "Rename" },
							{ _tag: "Item", value: "pin", label: open.pinned === true ? "Unpin" : "Pin" },
							{ _tag: "Separator" },
							{ _tag: "Item", value: "delete", label: "Delete", tone: "danger" },
						],
					},
					onEmit: only({ RequestedPick: ({ value }) => AiChatNativeMessage.PickedChatAction({ action: value }) }),
				}),
				Button(h, { label: "New chat", iconOnly: true, emphasis: "ghost", icon: Icon(h, "pencil", 20), onPress: AiChatNativeMessage.PressedNewChat() }),
			),
			status: model.failed && Callout(h, { tone: "danger" }, h.view.style({ flexDirection: "row", alignItems: "center", gap: themeOf(h).space.md }).children(
				h.text.style({ flex: 1 }).children("That didn't save. Try again."),
				Button(h, { label: "Dismiss", size: "sm", emphasis: "ghost", onPress: AiChatNativeMessage.PressedDismissFailure() }),
			)),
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
		}), ...dialogs)
	},
})

const RootMessage = UiSchema.TaggedEnum({
	/** the delete toast's Undo */
	PressedUndoDelete: { id: Schema.String },
})

// the toasts sit above the shell, so its deletes can post one; a deleted chat comes back from the
// toast's Undo, whatever screen is showing by then
const AiChatNativeNoDeps = Native.component({
	name: "AiChatNative",
	props: Schema.Struct({ stack: RouterStack.Stack(AiChatRoute) }),
	model: Schema.Struct({}),
	message: RootMessage,
	reads: { theme: themeSource },
}).make({
	init: () => ({}),
	update: {
		PressedUndoDelete: ($, { id }) => $.run(RestoreChat.make({ id })),
	},
	view: (h) =>
		Toaster(h, {
			action: (toast) => (toast.id.startsWith("deleted:") ? { label: "Undo", message: RootMessage.PressedUndoDelete({ id: toast.id.slice("deleted:".length) }) } : undefined),
			children: AiChatShell(h, { key: "shell", props: { stack: h.props.stack } }),
		}),
})

export const AiChatNative = AiChatNativeNoDeps.pipe(
	Component.provide(
		Layer.mergeAll(ListChats.layer, GetConversation.layer, GetSettings.layer, AskAssistant.layer, RefreshChats.layer, SelectVersion.layer, RateAnswer.layer, ChangeChat.layer, ChangeModel.layer, SaveDefaultModel.layer, RestoreChat.layer).pipe(Layer.provideMerge(ChatsLive)),
	),
)
