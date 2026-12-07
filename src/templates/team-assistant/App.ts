import { Command, Component, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Layer, Option, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import * as Agent from "../../agent/Agent.ts"
import { EmptyState } from "../../States.ts"
import { sx } from "../../Sx.ts"
import { clock, sampleNow } from "../shared/clock.ts"
import { AppFrame, frame, PageBar } from "../../AppFrame.ts"
import { followLinks, inMemory } from "../shared/links.ts"
import { me } from "./domain/Team.ts"
import { ChannelPage } from "./pages/channels/ChannelPage.ts"
import { SettingsPage } from "./pages/settings/SettingsPage.ts"
import { GetSettings } from "./queries/GetSettings.ts"
import { ListChannels } from "./queries/ListChannels.ts"
import { channelHref, homeHref, settingsHref, SIDEBAR, TeamAssistantRoute } from "./routes.ts"
import { TeamLive } from "./services/Team.ts"
import { localeSource } from "../../Locale.ts"

// The team assistant's root: it holds the route and the clock, draws the app frame (the channels and
// the agent's settings in the sidebar) and picks the page. It owns the `Team` service's lifetime, so
// every page shares one workspace. `TeamAssistantApp` reads the route from the Router you provide
// (main.ts provides the browser's); `TeamAssistant` brings its own in-memory Router, for mounting
// inside another app or a docs page, and takes the route to start on.

export const TeamAssistantMessage = UiSchema.TaggedEnum({
	ChangedRoute: { route: TeamAssistantRoute },
	FollowedLink: { href: Schema.String },
	Ticked: { now: Schema.String },
	/** an agent opens a channel by its id ("triage") */
	RequestedOpenChannel: { channel: Schema.String },
	RequestedOpenSettings: {},
})

const TeamAssistantProps = Schema.Struct({ route: Schema.optional(TeamAssistantRoute) })
const TeamAssistantModel = Schema.Struct({ route: TeamAssistantRoute, now: Schema.String })
type TeamAssistantModel = typeof TeamAssistantModel.Type

const FollowLinks = followLinks("TeamAssistant/FollowLinks", TeamAssistantRoute, (href) => TeamAssistantMessage.FollowedLink({ href }))

const TeamAssistantAgent = Agent.contract({
	component: "TeamAssistant",
	message: TeamAssistantMessage,
	id: () => "team-assistant",
	label: () => "Team assistant",
	snapshot: {
		schema: Schema.Struct({ page: Schema.String, path: Schema.String }),
		from: (model: TeamAssistantModel) => ({ page: model.route._tag, path: TeamAssistantRoute.print(model.route) }),
	},
	actions: {
		RequestedOpenChannel: { description: "Open a channel by its id: triage, payments or general" },
		RequestedOpenSettings: { description: "Open the agent's settings" },
	},
})

const push = (route: TeamAssistantRoute) => Router.push(TeamAssistantRoute, route).pipe(Command.asNoop)

export const TeamAssistantNoDeps = Html.component({
	name: "TeamAssistant",
	props: TeamAssistantProps,
	model: TeamAssistantModel,
	message: TeamAssistantMessage,
	reads: { locale: localeSource },
	queries: {
		channels: { query: ListChannels, args: () => ({}) },
		settings: { query: GetSettings, args: () => ({}) },
	},
}).make({
	init: ($) => ({ route: $.props.route ?? TeamAssistantRoute.Home(), now: sampleNow }),
	subscriptions: ($) => [
		Router.subscription(TeamAssistantRoute, $.model.route, (route) => TeamAssistantMessage.ChangedRoute({ route })),
		clock((now) => TeamAssistantMessage.Ticked({ now })),
		TeamAssistantAgent($),
	],
	update: {
		ChangedRoute: ($, { route }) => $.evolve({ route }),
		Ticked: ($, { now }) => $.evolve({ now }),
		FollowedLink: ($, { href }) => Option.match(TeamAssistantRoute.parse(href), { onNone: () => $.model, onSome: (route) => $.run(push(route)) }),
		RequestedOpenChannel: ($, { channel }) => $.run(push(TeamAssistantRoute.Channel({ params: { channel: channel.replace(/^#/u, "") } }))),
		RequestedOpenSettings: ($) => $.run(push(TeamAssistantRoute.Settings())),
	},
	view: (h, { route, now }) => {
		const channels = AsyncResult.getOrElse(h.queries.channels, () => [])
		const name = AsyncResult.isSuccess(h.queries.settings) ? h.queries.settings.value.name : "Scout"
		const first = channels[0]?.id ?? "triage"
		const current = route._tag === "Home" ? first : route._tag === "Channel" || route._tag === "Thread" ? route.params.channel
			: route._tag === "Settings" ? "settings" : undefined
		// one page for every channel and thread: Scout's reply keeps streaming when a thread opens
		const channel = (id: string, thread: string | null) => ChannelPage(h, { key: "channel", props: { channel: id, thread, now } })
		return h.div.attrs(sx(frame.root)).onMount(FollowLinks()).children(AppFrame(h, {
			sidebarId: SIDEBAR,
			app: { name: "Commons", mark: "C", href: homeHref() },
			agentId: "team-assistant-shell",
			account: { name: me.name, meta: "Product team" },
			current,
			sections: [
				...(channels.length === 0 ? [] : [{ label: "Channels", items: channels.map((c) => ({ id: c.id, label: `# ${c.name}`, href: channelHref(c.id), icon: "chat" as const })) }]),
				{ label: "Agent", items: [{ id: "settings", label: `${name} settings`, href: settingsHref(), icon: "bot" as const }] },
			],
			main: TeamAssistantRoute.match(route, {
				Home: () => channel(first, null),
				Channel: (route) => channel(route.params.channel, null),
				Thread: (route) => channel(route.params.channel, route.params.thread),
				Settings: () => SettingsPage(h, { key: "settings" }),
				NotFound: () => h.div.attrs(sx(frame.page)).children(PageBar(h, { sidebarId: SIDEBAR, trail: [{ label: "Not found" }] }), EmptyState(h, {
					headingLevel: 2, title: "Page not found", hint: "This link doesn’t match any channel or page.",
					actions: [h.a.attrs({ href: homeHref() }).children("Go to the first channel")],
				})),
			}),
		}))
	},
})

/** The root for a browser entry: the route comes from the Router the entry provides. */
export const TeamAssistantApp = TeamAssistantNoDeps.pipe(
	Component.provide(Layer.mergeAll(ListChannels.layer, GetSettings.layer).pipe(Layer.provideMerge(TeamLive))),
)

/** The whole app on its own in-memory Router, starting at `route` (the first channel by default). */
export const TeamAssistant = TeamAssistantApp.pipe(Component.provide((props: { readonly route?: TeamAssistantRoute | undefined }) =>
	inMemory({ routes: TeamAssistantRoute, url: TeamAssistantRoute.print(props.route ?? TeamAssistantRoute.Home()) })))
