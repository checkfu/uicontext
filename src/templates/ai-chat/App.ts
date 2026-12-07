import { Command, Component, Mount, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Option, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import * as Agent from "../../agent/Agent.ts"
import { AgentConfirm } from "../../agent/AgentConfirm.ts"
import { AppShell } from "../../AppShell.ts"
import { sx } from "../../Sx.ts"
import { scheme } from "../../themes.stylex.ts"
import { Toaster } from "../../Toast.ts"
import { color, corner, font, space, weight } from "../../tokens.stylex.ts"
import { clock, sampleNow } from "../shared/clock.ts"
import { frame } from "../../AppFrame.ts"
import { followLinks } from "../shared/links.ts"
import { TrackWidth } from "../shared/width.ts"
import { SettingsSheet } from "./components/SettingsSheet.ts"
import { Sidebar } from "./components/Sidebar.ts"
import { ChatsTag } from "./domain/Chat.ts"
import { ChatPage } from "./pages/chats/ChatPage.ts"
import { GetSettings } from "./queries/GetSettings.ts"
import { AiChatRoute, homeHref } from "./routes.ts"
import { Chats, ChatsFixture, ChatsLive } from "./services/Chats.ts"
import { me } from "./services/seed.ts"
import { localeSource } from "../../Locale.ts"

// The chat app's root: the sidebar of chats and projects beside the open chat, the settings sheet, and the toasts
// that offer Undo. It holds the route, the clock and which dialogs are open, and it owns the `Chats`
// service's lifetime. On a phone the sidebar is a drawer over a full-screen chat.
//
// `AiChatApp` reads the route from the Router you provide (main.ts provides the browser's);
// `AiChat` brings its own in-memory Router, for a docs page or another app.

export const AiChatMessage = UiSchema.TaggedEnum({
	ChangedRoute: { route: AiChatRoute },
	FollowedLink: { href: Schema.String },
	Ticked: { now: Schema.String },
	ChangedWidth: { phone: Schema.Boolean },
	RequestedSettingsSidebar: {},
	RequestedCloseSettings: {},
	RequestedShareSidebar: { id: Schema.String },
	RequestedShareChat: {},
	RequestedCloseShareChat: {},
	ClickedUndoDelete: { id: Schema.String },
	/** an agent opens a chat by id, or a new one */
	RequestedOpen: { chat: Schema.optional(Schema.String) },
})

export class RestoreChat extends Command.Service<RestoreChat>()("ai-chat/RestoreChat", {
	args: { id: Schema.String }, invalidates: () => [ChatsTag],
}) {
	static readonly layer = this.toLayer(Chats.useSync((chats) => ({ id }) => Effect.ignore(chats.restore(id))))
}

const AiChatProps = Schema.Struct({
	route: Schema.optional(AiChatRoute),
	/** who is signed in; the sample person when left out */
	account: Schema.optional(Schema.Struct({ name: Schema.String, meta: Schema.String })),
	/** the sample to start from, for a preview: the stress case or an empty account; read where the service is built */
	fixture: Schema.optional(Schema.Literals(["sample", "worst", "empty"])),
})
const AiChatModel = Schema.Struct({
	route: AiChatRoute,
	now: Schema.String,
	phone: Schema.Boolean,
	settings: Schema.Boolean,
	/** the chat whose share dialog is open */
	sharing: Schema.NullOr(Schema.String),
	/** numbers the new chats opened here, for their ids */
	fresh: Schema.Number,
})
type AiChatModel = typeof AiChatModel.Type

/** the sidebar's id: the chat's header opens it on a phone */
const SIDEBAR = "ai-chat-sidebar"

const FollowLinks = followLinks("AiChat/FollowLinks", AiChatRoute, (href) => AiChatMessage.FollowedLink({ href }))
const push = (route: AiChatRoute) => Router.push(AiChatRoute, route).pipe(Command.asNoop)

const AiChatAgent = Agent.contract({
	component: "AiChat",
	message: AiChatMessage,
	id: () => "ai-chat",
	label: () => "Chat app",
	snapshot: {
		schema: Schema.Struct({ page: Schema.String, chat: Schema.NullOr(Schema.String) }),
		from: (model: AiChatModel) => ({ page: model.route._tag, chat: model.route._tag === "Chat" ? model.route.params.id : null }),
	},
	actions: {
		RequestedOpen: { description: "Open a chat by its id, or a new chat without one" },
		RequestedSettingsSidebar: { description: "Open the settings" },
	},
})

// when the page loaded, so a new chat's id differs from the last visit's
const loaded = Date.now().toString(36)

/** A new chat's id: unique in this page, and in the account once its first message is sent. */
const freshId = (n: number) => `chat-${loaded}-${n}`

const styles = stylex.create({
	frame: { containerType: "inline-size" },
	shell: { height: "100%", minHeight: 0 },
	brand: { display: "flex", alignItems: "center", gap: space.md, minWidth: 0, paddingInline: space.xs, color: color.fg, fontSize: font.base, fontWeight: weight.semibold, textDecoration: "none", borderRadius: corner.control },
	mark: { display: "grid", placeItems: "center", flexShrink: 0, width: 24, height: 24, borderRadius: corner.tag, color: color.accentFg, backgroundColor: color.accent, fontSize: font.xs },
})

export const AiChatNoDeps = Html.component({
	name: "AiChat",
	props: AiChatProps,
	model: AiChatModel,
	message: AiChatMessage,
	reads: { locale: localeSource },
	queries: { settings: { query: GetSettings, args: () => ({}) } },
	restore: (model) => ({ ...model, settings: false, sharing: null }),
}).make({
	init: ($) => ({ route: $.props.route ?? AiChatRoute.Home(), now: sampleNow, phone: false, settings: false, sharing: null, fresh: 0 }),
	subscriptions: ($) => [
		Router.subscription(AiChatRoute, $.model.route, (route) => AiChatMessage.ChangedRoute({ route })),
		clock((now) => AiChatMessage.Ticked({ now })),
		AiChatAgent($),
	],
	update: {
		ChangedRoute: ($, { route }) => $.evolve({
			route,
			// each visit to a new chat starts a new one
			fresh: (n) => ((route._tag === "Home" || route._tag === "Project") && AiChatRoute.print(route) !== AiChatRoute.print($.model.route) ? n + 1 : n),
			sharing: (id) => (route._tag === "Chat" && route.params.id === id ? id : null),
		}),
		FollowedLink: ($, { href }) => Option.match(AiChatRoute.parse(href), { onNone: () => $.model, onSome: (route) => $.run(push(route)) }),
		Ticked: ($, { now }) => $.evolve({ now }),
		ChangedWidth: ($, { phone }) => $.evolve({ phone }),
		RequestedSettingsSidebar: ($) => $.evolve({ settings: true }),
		RequestedCloseSettings: ($) => $.evolve({ settings: false }),
		RequestedShareSidebar: ($, { id }) => {
			const open = $.model.route._tag === "Chat" && $.model.route.params.id === id
			return open ? $.evolve({ sharing: id }) : $.evolve({ sharing: id }).run(push(AiChatRoute.Chat({ params: { id } })))
		},
		RequestedShareChat: ($) => ($.model.route._tag === "Chat" ? $.evolve({ sharing: $.model.route.params.id }) : $.model),
		RequestedCloseShareChat: ($) => $.evolve({ sharing: null }),
		ClickedUndoDelete: ($, { id }) => $.run(RestoreChat.make({ id })),
		RequestedOpen: ($, { chat }) => $.run(push(chat === undefined ? AiChatRoute.Home() : AiChatRoute.Chat({ params: { id: chat } }))),
	},
	view: (h, model) => {
		const { route, now } = model
		const theme = AsyncResult.getOrElse(h.queries.settings, () => undefined)?.settings.theme ?? "system"
		const account = h.props.account ?? { name: me.name, meta: "Plus plan" }
		const newId = freshId(model.fresh)
		const chat = route._tag === "Chat" ? route.params.id : route._tag === "Home" || route._tag === "Project" ? newId : undefined
		return h.div.attrs(sx(frame.root, scheme[theme], styles.frame)).onMount(FollowLinks()).children(
			Toaster(h, {
				style: frame.root,
				action: (toast) => toast.id.startsWith("deleted:")
					? { label: "Undo", message: AiChatMessage.ClickedUndoDelete({ id: toast.id.slice("deleted:".length) }) }
					: undefined,
				children: [
					h.div.attrs(sx(styles.shell)).onMount(TrackWidth({ at: 640 }).pipe(Mount.map((wide) => AiChatMessage.ChangedWidth({ phone: !wide })))).children(
						AppShell(h, {
							props: { label: "Chats", agentId: "ai-chat-shell", sidebarWidth: 272, headerToggle: true, sidebarId: SIDEBAR },
							onEmit: () => undefined,
							slots: {
								sidebarHeader: h.a.attrs({ href: homeHref(), ...sx(styles.brand) }).children(
									h.span.attrs({ "aria-hidden": "true", ...sx(styles.mark) }).children("✦"),
									"Parley",
								),
								sidebar: Sidebar(h, {
									props: {
										...(route._tag === "Chat" ? { current: route.params.id } : {}),
										...(route._tag === "Project" ? { currentProject: route.params.id } : {}),
										now,
										account,
									},
									onEmit: {
										RequestedSettings: () => AiChatMessage.RequestedSettingsSidebar(),
										RequestedShare: ({ id }) => AiChatMessage.RequestedShareSidebar({ id }),
									},
								}),
								main: chat === undefined
									? h.div.attrs(sx(frame.page)).children(h.p.children("This page doesn't exist."), h.a.attrs({ href: homeHref() }).children("Start a new chat"))
									: ChatPage(h, {
										key: chat,
										props: {
											id: chat,
											fresh: route._tag !== "Chat",
											...(route._tag === "Project" ? { project: route.params.id } : {}),
											now,
											sidebarId: SIDEBAR,
											nextId: `${freshId(model.fresh + 1)}-summary`,
											sharing: model.sharing === chat,
											person: account.name.split(/\s+/u)[0] ?? account.name,
											phone: model.phone,
										},
										onEmit: {
											RequestedShare: () => AiChatMessage.RequestedShareChat(),
											RequestedCloseShare: () => AiChatMessage.RequestedCloseShareChat(),
										},
									}),
							},
						}),
					),
					SettingsSheet(h, { props: { open: model.settings }, onEmit: { RequestedClose: () => AiChatMessage.RequestedCloseSettings() } }),
				],
			}),
			AgentConfirm(h, {}),
		)
	},
})

/** The root for a browser entry: the route comes from the Router the entry provides. */
export const AiChatApp = AiChatNoDeps.pipe(
	Component.provide(Layer.mergeAll(GetSettings.layer, RestoreChat.layer).pipe(Layer.provideMerge(ChatsLive))),
)

/** The whole app on its own in-memory Router, starting at `route` (a new chat by default), from the `fixture` sample. */
export const AiChat = AiChatApp.pipe(Component.provide((props: { readonly route?: AiChatRoute | undefined; readonly fixture?: "sample" | "worst" | "empty" | undefined }) =>
	props.fixture === undefined
		? Router.memory({ routes: AiChatRoute, url: AiChatRoute.print(props.route ?? AiChatRoute.Home()) })
		: Layer.mergeAll(Router.memory({ routes: AiChatRoute, url: AiChatRoute.print(props.route ?? AiChatRoute.Home()) }), Layer.succeed(ChatsFixture, props.fixture))))
