import { Command, Component, Router, UiSchema } from "effect/ui"
import { RemoveBot } from "./writes.ts"
import { only } from "../../Emit.ts"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Option, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import * as Agent from "../../agent/Agent.ts"
import { AgentConfirm } from "../../agent/AgentConfirm.ts"
import { AppShell } from "../../AppShell.ts"
import { QueryView } from "../../QueryView.ts"
import { EmptyState } from "../../States.ts"
import { SkeletonList } from "../../Skeleton.ts"
import { sx } from "../../Sx.ts"
import { color, corner, font, space, weight } from "../../tokens.stylex.ts"
import { clock, sampleNow } from "../shared/clock.ts"
import { frame, FrameIcon } from "../../AppFrame.ts"
import { followLinks, inMemory } from "../shared/links.ts"
import { Sidebar, type SidebarPage } from "./components/Sidebar.ts"
import { DirectoryPage } from "./pages/directory/DirectoryPage.ts"
import { TodayPage } from "./pages/today/TodayPage.ts"
import { WatchBots, WatchGroups, WatchReports, WatchRoutines, WatchWaiting } from "./queries/WatchBots.ts"
import { botOf, BotsRoute, directoryHref, newHref, panelOf, todayHref } from "./routes.ts"
import { BotsLive } from "./services/Bots.ts"
import { localeSource } from "../../Locale.ts"

// Today is the first screen; every other page loads on its first visit, so opening the app fetches only what Today draws.
const BotPage = Component.lazy("BotPage", () => import("./pages/bots/BotPage.ts").then((module) => module.BotPage))
const ConnectionsPage = Component.lazy("ConnectionsPage", () => import("./pages/connections/ConnectionsPage.ts").then((module) => module.ConnectionsPage))
const UsagePage = Component.lazy("UsagePage", () => import("./pages/usage/UsagePage.ts").then((module) => module.UsagePage))
const JoinPage = Component.lazy("JoinPage", () => import("./pages/members/JoinPage.ts").then((module) => module.JoinPage))
const MembersPage = Component.lazy("MembersPage", () => import("./pages/members/MembersPage.ts").then((module) => module.MembersPage))
const ActivityPage = Component.lazy("ActivityPage", () => import("./pages/activity/ActivityPage.ts").then((module) => module.ActivityPage))
const AutoReviewPage = Component.lazy("AutoReviewPage", () => import("./pages/review/AutoReviewPage.ts").then((module) => module.AutoReviewPage))
const PolicyPage = Component.lazy("PolicyPage", () => import("./pages/policy/PolicyPage.ts").then((module) => module.PolicyPage))
const GroupPage = Component.lazy("GroupPage", () => import("./pages/groups/GroupPage.ts").then((module) => module.GroupPage))
const NewGroupPage = Component.lazy("NewGroupPage", () => import("./pages/groups/NewGroupPage.ts").then((module) => module.NewGroupPage))
const NewBotPage = Component.lazy("NewBotPage", () => import("./pages/new/NewBotPage.ts").then((module) => module.NewBotPage))
const PagesPage = Component.lazy("PagesPage", () => import("./pages/kept/PagesPage.ts").then((module) => module.PagesPage))
const SearchPage = Component.lazy("SearchPage", () => import("./pages/search/SearchPage.ts").then((module) => module.SearchPage))
const SchedulePage = Component.lazy("SchedulePage", () => import("./pages/schedule/SchedulePage.ts").then((module) => module.SchedulePage))

// Bots' root: the sidebar of bots and groups beside the page. It holds the route, the clock and the
// sidebar's search, reads the live lists every page shares, and owns the `Bots` service's lifetime.
// On a narrow frame the sidebar is a drawer over the page.
//
// `BotsApp` reads the route from the Router you provide (main.ts provides the browser's);
// `BotsTemplate` brings its own in-memory Router, for a docs page or another app.

export const BotsAppMessage = UiSchema.TaggedEnum({
	ChangedRoute: { route: BotsRoute },
	FollowedLink: { href: Schema.String },
	Ticked: { now: Schema.String },
	UpdatedSearch: { query: Schema.String },
	/** an agent opens a bot, with its panel on its profile, memory or skills */
	RequestedOpenBot: { bot: Schema.String, panel: Schema.optional(Schema.Literals(["Profile", "Memory", "Skills", "Team", "Secrets", "Channels"])) },
	RequestedOpenGroup: { group: Schema.String },
	RequestedOpenPage: { page: Schema.Literals(["today", "bots", "routines", "new", "new-group", "connections", "usage", "members", "activity", "pages"]) },
	ClickedRetry: {},
	RequestedRemove: { bot: Schema.String, leave: Schema.Boolean },
	FailedRemove: { bot: Schema.String, reason: Schema.String },
})

const BotsAppProps = Schema.Struct({ route: Schema.optional(BotsRoute) })
const BotsAppModel = Schema.Struct({
	route: BotsRoute,
	now: Schema.String,
	query: Schema.String,
	/** why the last delete or leave was refused, shown on that bot's profile */
	removeRefused: Schema.optional(Schema.NullOr(Schema.Struct({ bot: Schema.String, reason: Schema.String }))),
})
type BotsAppModel = typeof BotsAppModel.Type

const SIDEBAR = "bots-sidebar"

const FollowLinks = followLinks("Bots/FollowLinks", BotsRoute, (href) => BotsAppMessage.FollowedLink({ href }))
const push = (route: BotsRoute) => Router.push(BotsRoute, route).pipe(Command.asNoop)

const ReloadBots = Command.make("bot-console/ReloadBots", {}, () =>
	Effect.as(Effect.all([WatchBots.invalidate(), WatchGroups.invalidate(), WatchRoutines.invalidate(), WatchReports.invalidate(), WatchWaiting.invalidate()]), Component.noop))

const BotsAgent = Agent.contract({
	component: "Bots",
	message: BotsAppMessage,
	id: () => "bot-console",
	label: () => "Bots",
	snapshot: {
		schema: Schema.Struct({ page: Schema.String, path: Schema.String }),
		from: (model: BotsAppModel) => ({ page: model.route._tag, path: BotsRoute.print(model.route) }),
	},
	actions: {
		RequestedOpenBot: { description: "Open a bot's conversation by its id, with its panel on its profile, memory or skills" },
		RequestedOpenGroup: { description: "Open a group conversation by its id" },
		RequestedOpenPage: { description: "Open Today, all bots, the routines, a new bot, a new group, the connections, usage, members, the activity log or the pages bots keep" },
		UpdatedSearch: { description: "Filter the sidebar's bots by name, role or status" },
	},
})

const pages = {
	today: BotsRoute.Today(), bots: BotsRoute.Directory(), routines: BotsRoute.Schedule(), new: BotsRoute.New(), "new-group": BotsRoute.NewGroup(), connections: BotsRoute.Connections(), usage: BotsRoute.Usage(), members: BotsRoute.Members(), activity: BotsRoute.Activity(), review: BotsRoute.ReviewSettings(), policy: BotsRoute.PolicySettings(), pages: BotsRoute.Pages(),
} as const

const sidebarPage = (route: BotsRoute): SidebarPage =>
	route._tag === "Today" ? "today" : route._tag === "Directory" ? "directory" : route._tag === "Schedule" ? "schedule"
		: route._tag === "New" || route._tag === "NewGroup" ? "new" : route._tag === "Connections" ? "connections" : route._tag === "Usage" ? "usage" : route._tag === "Members" ? "members" : route._tag === "Activity" ? "activity" : route._tag === "ReviewSettings" ? "review" : route._tag === "PolicySettings" ? "policy" : route._tag === "Pages" || route._tag === "Page" ? "pages" : route._tag === "Search" ? "search" : "other"

const styles = stylex.create({
	shell: { height: "100%", minHeight: 0 },
	brand: { display: "flex", alignItems: "center", gap: space.md, minWidth: 0, paddingInline: space.xs, color: color.fg, fontSize: font.base, fontWeight: weight.semibold, textDecoration: "none", borderRadius: corner.control },
	mark: { display: "grid", placeItems: "center", flexShrink: 0, width: 24, height: 24, borderRadius: corner.tag, color: color.panel, backgroundColor: color.fg },
	page: { display: "flex", flexDirection: "column", flexGrow: 1, minHeight: 0, height: "100%", backgroundColor: color.panel },
})

export const BotsAppNoDeps = Html.component({
	name: "Bots",
	props: BotsAppProps,
	model: BotsAppModel,
	message: BotsAppMessage,
	reads: { locale: localeSource },
	queries: {
		bots: { query: WatchBots, args: () => ({}) },
		groups: { query: WatchGroups, args: () => ({}) },
		routines: { query: WatchRoutines, args: () => ({}) },
		reports: { query: WatchReports, args: () => ({}) },
		waiting: { query: WatchWaiting, args: () => ({}) },
	},
}).make({
	init: ($) => ({ route: $.props.route ?? BotsRoute.Today(), now: sampleNow, query: "" }),
	subscriptions: ($) => [
		Router.subscription(BotsRoute, $.model.route, (route) => BotsAppMessage.ChangedRoute({ route })),
		clock((now) => BotsAppMessage.Ticked({ now })),
		BotsAgent($),
	],
	update: {
		ChangedRoute: ($, { route }) => $.evolve({ route }),
		FollowedLink: ($, { href }) => Option.match(BotsRoute.parse(href), { onNone: () => $.model, onSome: (route) => $.run(push(route)) }),
		Ticked: ($, { now }) => $.evolve({ now }),
		UpdatedSearch: ($, { query }) => $.evolve({ query }),
		RequestedOpenBot: ($, { bot, panel }) => $.run(push(
			panel === "Memory" ? BotsRoute.Memory({ params: { bot } }) : panel === "Skills" ? BotsRoute.Skills({ params: { bot } }) : panel === "Team" ? BotsRoute.Team({ params: { bot } }) : panel === "Secrets" ? BotsRoute.Secrets({ params: { bot } }) : panel === "Channels" ? BotsRoute.Channels({ params: { bot }, search: {} }) : BotsRoute.Bot({ params: { bot } }),
		)),
		RequestedOpenGroup: ($, { group }) => $.run(push(BotsRoute.Group({ params: { group } }))),
		RequestedOpenPage: ($, { page }) => $.run(push(pages[page])),
		ClickedRetry: ($) => $.run(ReloadBots.make()),
		// away from its page first, so the page never shows the bot gone; refused, it comes back
		RequestedRemove: ($, { bot, leave }) => $.evolve({ removeRefused: null }).run(push(BotsRoute.Directory()), RemoveBot.make({ bot, leave }).pipe(Command.match({
			onSuccess: () => Component.noop,
			onFailure: ({ reason }) => BotsAppMessage.FailedRemove({ bot, reason }),
		}))),
		FailedRemove: ($, { bot, reason }) => $.evolve({ removeRefused: { bot, reason } }).run(push(BotsRoute.Bot({ params: { bot } }))),
	},
	view: (h, { route, now, query, removeRefused }) => {
		const list = <A>(result: AsyncResult.AsyncResult<ReadonlyArray<A>, unknown>) => AsyncResult.getOrElse(result, (): ReadonlyArray<A> => [])
		const loaded = AsyncResult.all({ bots: h.queries.bots, groups: h.queries.groups, routines: h.queries.routines, reports: h.queries.reports, waiting: h.queries.waiting })
		const ready = AsyncResult.isSuccess(loaded)
		const bots = list(h.queries.bots)
		const groups = list(h.queries.groups)
		const routines = list(h.queries.routines)
		const reports = list(h.queries.reports)
		const waiting = list(h.queries.waiting)
		const botId = botOf(route)
		const bot = bots.find((b) => b.id === botId)
		const group = route._tag === "Group" ? groups.find((g) => g.id === route.params.group) : undefined
		const empty = (title: string, hint: string, href = directoryHref(), action = "See all bots") =>
			h.div.attrs(sx(styles.page)).children(EmptyState(h, { headingLevel: 2, title, hint, actions: [h.a.attrs({ href }).children(action)] }))
		const page = () => {
			switch (route._tag) {
				case "Today": return TodayPage(h, { bots, reports, routines, waiting, now, sidebarId: SIDEBAR })
				case "Directory": return DirectoryPage(h, { bots, routines, reports, now, sidebarId: SIDEBAR })
				case "Schedule": return SchedulePage(h, { key: "schedule", props: { bots, routines, now, sidebarId: SIDEBAR } })
				case "New": return NewBotPage(h, { key: "new", props: { sidebarId: SIDEBAR } })
				case "NewGroup": return NewGroupPage(h, { key: "new-group", props: { bots, sidebarId: SIDEBAR } })
				case "Connections": return ConnectionsPage(h, { key: "connections", props: { bots, sidebarId: SIDEBAR } })
				case "Usage": return UsagePage(h, { key: "usage", props: { bots, sidebarId: SIDEBAR } })
				case "Members": return MembersPage(h, { key: "members", props: { sidebarId: SIDEBAR } })
				case "Activity": return ActivityPage(h, { key: "activity", props: { sidebarId: SIDEBAR } })
				case "ReviewSettings": return AutoReviewPage(h, { key: "review", props: { sidebarId: SIDEBAR } })
				case "PolicySettings": return PolicyPage(h, { key: "policy", props: { sidebarId: SIDEBAR } })
				case "Search": return SearchPage(h, { key: "search", props: { query: route.search.q ?? "", bots, groups, now, sidebarId: SIDEBAR } })
				case "Pages": case "Page": return PagesPage(h, { key: "pages", props: { page: route._tag === "Page" ? route.params.page : null, bots, now, sidebarId: SIDEBAR } })
				case "Group": return group === undefined
					? empty("This group doesn't exist", "It may have been deleted, or the link is mistyped.")
					: GroupPage(h, { key: group.id, props: { group, bots, reports, now, sidebarId: SIDEBAR } })
				case "NotFound": return empty("Page not found", "This link doesn't match any page.", todayHref(), "Go to Today")
				default: return bot === undefined
					? empty("This bot doesn't exist", "It may have been deleted, or the link is mistyped.")
					: BotPage(h, {
						key: bot.id,
						props: {
							bot, bots, routines, reports, now, panel: panelOf(route), sidebarId: SIDEBAR, ...(route._tag === "Report" ? { report: route.params.report } : {}),
							...(removeRefused?.bot === bot.id ? { removeRefused: removeRefused.reason } : {}),
						},
						onEmit: only({ Removing: ({ bot, leave }) => BotsAppMessage.RequestedRemove({ bot, leave }) }),
					})
			}
		}
		// a page draws its own frame; the skeleton and a failure sit in a plain one
		const main = () => ready ? page() : h.div.attrs(sx(styles.page)).children(QueryView(h, loaded, {
			label: "Loading",
			loading: () => SkeletonList(h, { label: "Loading", shape: "rows", count: 6 }),
			copy: { Unreachable: "Couldn’t load your bots." },
			retry: BotsAppMessage.ClickedRetry(),
			ready: () => null,
		}))
		// someone joining isn't in yet: the invitation stands alone, with no sidebar
		if (route._tag === "Join") return h.div.attrs(sx(frame.root, styles.shell)).onMount(FollowLinks()).children(JoinPage(h, { key: `join:${route.params.code}`, props: { code: route.params.code } }))
		return h.div.attrs(sx(frame.root, styles.shell)).onMount(FollowLinks()).children(
			AppShell(h, {
				props: { label: "Bots", agentId: "bot-console-shell", headerToggle: true, sidebarId: SIDEBAR },
				onEmit: () => undefined,
				slots: {
					sidebarHeader: h.a.attrs({ href: todayHref(), ...sx(styles.brand) }).children(
						h.span.attrs({ "aria-hidden": "true", ...sx(styles.mark) }).children(FrameIcon(h, "bot", 15)),
						"Bots",
					),
					sidebar: Sidebar(h, {
						bots, groups, routines, loading: !ready, page: sidebarPage(route), bot: bot?.id, group: group?.id, now, query, waiting: waiting.length,
						onQuery: (q) => BotsAppMessage.UpdatedSearch({ query: q }),
						create: { label: "New bot", pressed: BotsAppMessage.FollowedLink({ href: newHref() }) },
					}),
					main: main(),
				},
			}),
			AgentConfirm(h, {}),
		)
	},
})

/** The root for a browser entry: the route comes from the Router the entry provides. */
export const BotsApp = BotsAppNoDeps.pipe(Component.provide(
	Layer.mergeAll(WatchBots.layer, WatchGroups.layer, WatchRoutines.layer, WatchReports.layer, WatchWaiting.layer, RemoveBot.layer).pipe(Layer.provideMerge(BotsLive)),
))

/** The whole app on its own in-memory Router, starting at `route` (Today by default). */
export const BotsTemplate = BotsApp.pipe(Component.provide((props: { readonly route?: BotsRoute | undefined }) =>
	inMemory({ routes: BotsRoute, url: BotsRoute.print(props.route ?? BotsRoute.Today()) })))
