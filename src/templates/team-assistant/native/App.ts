import { Stack } from "@effect/ui-native/kit/Stack"
import * as Native from "@effect/ui-native/Native"
import { Command, Component, Router, RouterStack, UiSchema } from "effect/ui"
import { Layer, Option, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { localeSource } from "../../../locale/key.ts"
import { AppFrame, type FrameLink } from "../../../native/AppFrame.ts"
import { screenActions } from "../../../native/BarActions.ts"
import { EmptyState } from "../../../native/EmptyState.ts"
import { type Page, pageOf, withPage } from "../../../native/LargeTitle.ts"
import { LayoutProvider, type ServicesOf, screenTransition } from "../../../native/Layout.ts"
import { ThemeProvider, themeSource } from "../../../native/Theme.ts"
import { Toaster } from "../../../native/Toast.ts"
import { topOf, switchTab, SwitchTab } from "../../../layout/stack.ts"
import { clock, sampleNow } from "../../shared/clock.ts"
import { me } from "../domain/Team.ts"
import { GetChannel } from "../queries/GetChannel.ts"
import { GetSettings } from "../queries/GetSettings.ts"
import { GetThread } from "../queries/GetThread.ts"
import { ListChannels } from "../queries/ListChannels.ts"
import { channelHref, homeHref, settingsHref, TeamAssistantRoute } from "../routes.ts"
import { TeamLive } from "../services/Team.ts"
import { sampleFilePicker } from "../../../FilePicker.core.ts"
import { AskScout, ChannelScreen } from "./screens/ChannelScreen.ts"
import { ChannelsScreen } from "./screens/ChannelsScreen.ts"
import { SettingsScreen } from "./screens/SettingsScreen.ts"
import { AnswerApproval, DismissMessage, PostMessage, PostReply, React, SaveSettings } from "../writes.ts"

// The team assistant on a phone: a stack of screens over the same routes, queries and service as
// the browser's. The channels are the first screen; a channel and a thread push over it, and Back
// pops them. Channels and the agent's settings are the tabs; the drawer lists every channel.

const AssistantMessage = UiSchema.TaggedEnum({
	Navigated: { navigation: RouterStack.Navigation(TeamAssistantRoute) },
	Ticked: { now: Schema.String },
	ChangedDrawer: { open: Schema.Boolean },
	PressedBack: {},
	Opened: { href: Schema.String },
})

const tabHrefs = new Set([homeHref(), settingsHref()])

/** The places whose screens draw their large title at the top of their scroll. */
const scrollsTitle = (route: TeamAssistantRoute) => route._tag === "Home" || route._tag === "Settings"

/** Each route's screen. */
const screen = (s: Native.H<never>, route: TeamAssistantRoute, now: string, page?: Page) =>
	TeamAssistantRoute.match(route, {
		Home: () => ChannelsScreen(s, { key: "channels", props: withPage(page) }),
		Channel: ({ params }) => ChannelScreen(s, { key: `c-${params.channel}`, props: { channel: params.channel, thread: null, now } }),
		Thread: ({ params }) => ChannelScreen(s, { key: `t-${params.channel}-${params.thread}`, props: { channel: params.channel, thread: params.thread, now } }),
		Settings: () => SettingsScreen(s, { key: "settings", props: withPage(page) }),
		NotFound: () => s.view.style({ flex: 1, justifyContent: "center" }).children(EmptyState(s, { title: "Nothing here", hint: "This link doesn't open anything.", headingLevel: 2 })),
	})

/** What every screen needs, so the stack asks for all of it. */
type ScreenServices = ServicesOf<ReturnType<typeof screen>>

const AssistantShell = Native.component({
	name: "TeamAssistantShell",
	props: Schema.Struct({ stack: RouterStack.Stack(TeamAssistantRoute) }),
	model: Schema.Struct({ stack: RouterStack.Stack(TeamAssistantRoute), now: Schema.String, drawer: Schema.Boolean }),
	message: AssistantMessage,
	reads: { theme: themeSource, locale: localeSource },
	queries: {
		channels: { query: ListChannels, args: () => ({}) },
		settings: { query: GetSettings, args: () => ({}) },
	},
}).make({
	init: ($) => ({ stack: $.props.stack, now: sampleNow, drawer: false }),
	update: {
		// a link from the drawer closes it as the screen changes
		Navigated: ($, { navigation }) => $.evolve({ stack: (stack) => RouterStack.follow(TeamAssistantRoute, stack, navigation), drawer: false }),
		Ticked: ($, { now }) => $.evolve({ now }),
		ChangedDrawer: ($, { open }) => $.evolve({ drawer: open }),
		PressedBack: ($) => $.run(Router.Back.make().pipe(Command.asNoop)),
		// a tab starts its own screen fresh; a channel goes on top
		Opened: ($, { href }) =>
			Option.match(TeamAssistantRoute.parse(href), {
				onNone: () => $.model,
				onSome: (route) => $.evolve({ drawer: false }).run((tabHrefs.has(href) ? switchTab(TeamAssistantRoute, route) : Router.push(TeamAssistantRoute, route)).pipe(Command.asNoop)),
			}),
	},
	subscriptions: ({ model }) => [
		RouterStack.subscription(TeamAssistantRoute, model.stack, (navigation) => AssistantMessage.Navigated({ navigation })),
		clock((now) => AssistantMessage.Ticked({ now })),
	],
	view: (h, model) => {
		const channels = AsyncResult.getOrElse(h.queries.channels, () => [])
		const name = AsyncResult.isSuccess(h.queries.settings) ? h.queries.settings.value.name : "Scout"
		const titleOf = (route: TeamAssistantRoute) =>
			TeamAssistantRoute.match(route, {
				Home: () => "Channels",
				Channel: ({ params }) => `#${channels.find((c) => c.id === params.channel)?.name ?? params.channel}`,
				Thread: () => "Thread",
				Settings: () => `${name} settings`,
				NotFound: () => "Not found",
			})
		const tabs: ReadonlyArray<FrameLink> = [
			{ id: "home", label: "Channels", href: homeHref(), icon: "chat" },
			{ id: "settings", label: `${name} settings`, href: settingsHref(), icon: "bot" },
		]
		const top = topOf(model.stack)
		// the first screen draws its large title and scrolls it away
		const pageFor = (entry: RouterStack.Entry<TeamAssistantRoute>): Page | undefined =>
			entry.id === model.stack[0]?.id && scrollsTitle(entry.route) ? pageOf(entry, titleOf(entry.route)) : undefined
		const first = model.stack.length === 1 ? model.stack[0] : undefined
		const under = model.stack[model.stack.length - 2]?.route
		const current = top._tag === "Settings" ? "settings" : top._tag === "Channel" || top._tag === "Thread" ? `channel:${top.params.channel}` : "home"
		return Toaster(h, {
			children: (toasts) => AppFrame(h, {
				overlay: toasts,
				app: { name: "Commons", mark: "C", href: homeHref() },
				sections: [
					{ items: tabs },
					...(channels.length === 0 ? [] : [{ label: "Channels", items: channels.map((c) => ({ id: `channel:${c.id}`, label: `# ${c.name}`, href: channelHref(c.id), icon: "chat" as const })) }]),
				],
				tabBar: tabs,
				current,
				title: titleOf(top),
				page: first === undefined ? undefined : pageFor(first),
				account: { name: me.name, meta: "Product team" },
				navigate: (href) => AssistantMessage.Opened({ href }),
				drawer: { open: model.drawer, onOpenChange: (open) => AssistantMessage.ChangedDrawer({ open }) },
				...(under === undefined ? {} : { back: { onPress: AssistantMessage.PressedBack(), label: titleOf(under) } }),
				main: Stack(h, {
					transition: screenTransition(h),
					entries: model.stack,
					// each screen can put its own buttons in the bar, such as Settings' Save
					screen: (s, entry): Native.NoTextInput<never, ScreenServices> => screenActions<ScreenServices>(s, { entry, top: entry.id === model.stack.at(-1)?.id, view: () => screen(s, entry.route, model.now, pageFor(entry)) }),
				}),
			}),
		})
	},
})

const AssistantNoDeps = Native.component({
	name: "TeamAssistantNative",
	props: Schema.Struct({ stack: RouterStack.Stack(TeamAssistantRoute) }),
	model: Schema.Struct({}),
	message: Schema.Never,
}).make({
	init: () => ({}),
	update: ($) => $.model,
	view: (h) => ThemeProvider(h, { view: () => LayoutProvider(h, { view: () => AssistantShell(h, { props: { stack: h.props.stack } }) }) }),
})

const services = Layer.mergeAll(
	SwitchTab.layer,
	ListChannels.layer, GetChannel.layer, GetThread.layer, GetSettings.layer,
	PostMessage.layer, PostReply.layer, AskScout.layer, React.layer, DismissMessage.layer, AnswerApproval.layer, SaveSettings.layer,
	// the sample's photos and files; an app gives its own pickers with `filePickerLayer`
	sampleFilePicker(),
)

/** The root for a native entry: the stack comes from the Router the entry provides. */
export const TeamAssistantNative = AssistantNoDeps.pipe(Component.provide(services.pipe(Layer.provideMerge(TeamLive))))
