import * as Native from "@effect/ui-native/Native"
import { Command, Component, Router, RouterStack, UiSchema } from "effect/ui"
import { Layer, Option, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { localeSource } from "../../../locale/key.ts"
import { AppFrame, type FrameSection } from "../../../native/AppFrame.ts"
import { Button } from "../../../native/Button.ts"
import { EmptyState } from "../../../native/EmptyState.ts"
import { headedPage, type Page, pageOf, pastPageTitle, withPage } from "../../../native/LargeTitle.ts"
import { Icon } from "../../../native/Icon.ts"
import { LayoutProvider, layoutOf, layoutSource, type ServicesOf, sidebarShows, splitPush, stackPanes } from "../../../native/Layout.ts"
import { ThemeProvider, themeOf, themeSource } from "../../../native/Theme.ts"
import { Toaster } from "../../../native/Toast.ts"
import { pushTo, topOf, switchTab, SwitchTab } from "../../../layout/stack.ts"
import { clock, sampleNow } from "../../shared/clock.ts"
import { company, me } from "../domain/Bot.ts"
import { LinkCards } from "../queries/LinkCards.ts"
import { ListMemory } from "../queries/ListMemory.ts"
import { ListSkills } from "../queries/ListSkills.ts"
import { ListPages } from "../queries/ListPages.ts"
import { ListTeam } from "../queries/ListTeam.ts"
import { ListAccounts } from "../queries/ListAccounts.ts"
import { ListTeamBots } from "../queries/ListTeamBots.ts"
import { ListSecrets } from "../queries/ListSecrets.ts"
import { WatchBots, WatchGroups, WatchReports, WatchRoutines, WatchWaiting } from "../queries/WatchBots.ts"
import { WatchGroupSession, WatchSession } from "../queries/WatchSession.ts"
import { botHref, BotsRoute, connectionsHref, directoryHref, pagesHref, searchHref, scheduleHref, todayHref, usageHref, membersHref, activityHref, reviewHref, policyHref } from "../routes.ts"
import { BotsLive } from "../services/Bots.ts"
import { KeepControl } from "../queries/KeepControl.ts"
import { AnswerAction, ChangeControl, MakeGroup, MarkBotRead, MarkGroupSeen, MessageBot, MessageGroup, StopReply } from "./commands.ts"
import { BotScreen } from "./screens/BotScreen.ts"
import { Directory } from "./screens/Directory.ts"
import { Learned } from "./screens/Learned.ts"
import { NewBot } from "./screens/NewBot.ts"
import { NewGroup } from "./screens/NewGroup.ts"
import { GroupScreen } from "./screens/Group.ts"
import { PagesScreen } from "./screens/Pages.ts"
import { TeamScreen } from "./screens/Team.ts"
import { SecretsScreen } from "./screens/Secrets.ts"
import { ChannelsScreen } from "./screens/Channels.ts"
import { SearchScreen } from "./screens/Search.ts"
import { UsageScreen } from "./screens/Usage.ts"
import { MembersScreen } from "./screens/Members.ts"
import { ActivityScreen } from "./screens/Activity.ts"
import { RoutineScreen, routineTitlePast } from "./screens/Routine.ts"
import { AutoReviewScreen } from "./screens/AutoReview.ts"
import { PolicyScreen } from "./screens/Policy.ts"
import { ConnectionsScreen } from "./screens/Connections.ts"
import { JoinScreen } from "./screens/Join.ts"
import { GetUsage } from "../queries/GetUsage.ts"
import { GetBudgets, SetLimit } from "../queries/Budgets.ts"
import { GetActivity } from "../queries/Activity.ts"
import { ChangeAutoReview, WatchAutoReview } from "../queries/AutoReview.ts"
import { ChangePolicy, WatchPolicy } from "../queries/Policy.ts"
import { ChangeMembers, GetInvitation, GetMembers, JoinWorkspace } from "../queries/Members.ts"
import { SearchWork } from "../queries/SearchWork.ts"
import { SettingsScreen } from "./screens/Settings.ts"
import { ReportScreen, reportTitlePast } from "./screens/ReportScreen.ts"
import { ScheduleScreen } from "./screens/Schedule.ts"
import { Today } from "./screens/Today.ts"
import { ChangeAppEvent, ChangeBotMemory, ChangeBotSkill, ChangeChannels, ChangePage, ChangeRoutine, ChangeWebhook, ChangeSecret, ChangeSettings, ChangeTeam, CreateBot, MarkReportRead, ShareAccount, AddTeamBot } from "../writes.ts"

// Bots on a phone: a stack of screens over the same routes, queries and service as the browser's.
// Today, Bots and Routines are the tab bar; the drawer lists every bot. A bot's conversation pushes
// over a list, and its report, memory and skills over it. New bot is on every screen's bar. On a
// tablet the places sit in a sidebar, and held sideways a bot opens beside the list it came from.

const BotsMessage = UiSchema.TaggedEnum({
	Navigated: { navigation: RouterStack.Navigation(BotsRoute) },
	Ticked: { now: Schema.String },
	ChangedDrawer: { open: Schema.Boolean },
	PressedBack: {},
	Opened: { href: Schema.String },
	PressedNewBot: {},
	ClosedNewBot: {},
	ClosedNewGroup: {},
	CreatedGroup: { group: Schema.String },
	CreatedBot: {},
	/** the toast's Open, on a new bot */
	PressedOpenBot: { bot: Schema.String },
})

/** The routes that open in the detail pane on a split screen. */
const isRecord = (route: BotsRoute) => route._tag === "Bot" || route._tag === "Routine" || route._tag === "Report" || route._tag === "Memory" || route._tag === "Skills" || route._tag === "Team" || route._tag === "Secrets" || route._tag === "Channels" || route._tag === "Settings" || route._tag === "Page" || route._tag === "Group"

const BotsModel = Schema.Struct({
	stack: RouterStack.Stack(BotsRoute),
	now: Schema.String,
	drawer: Schema.Boolean,
	/** the new bot's sheet, while open, with a count that names each opening */
	creating: Schema.NullOr(Schema.Number),
	opened: Schema.Number,
})

const push = pushTo(BotsRoute)

/** The link a route lights up, in the drawer and the tab bar. */
const currentLink = (route: BotsRoute): string | undefined => {
	switch (route._tag) {
		case "Today": return "today"
		case "Directory": return "bots"
		case "Schedule": return "routines"
		case "Pages": case "Page": return "pages"
		case "Search": return "search"
		case "Connections": return "connections"
		case "Usage": return "usage"
		case "Members": return "members"
		case "Activity": return "activity"
		case "ReviewSettings": return "review"
		case "PolicySettings": return "policy"
		case "Bot": case "Report": case "Routine": case "Memory": case "Skills": case "Team": case "Secrets": case "Settings": case "Channels": return `bot:${route.params.bot}`
		default: return undefined
	}
}

/** The places whose screens draw their large title at the top of what they scroll. */
const scrollsTitle = (route: BotsRoute) => {
	switch (route._tag) {
		case "Today": case "Directory": case "New": case "NewGroup": case "Schedule": case "Pages": case "Usage": case "Members": case "Connections": case "NotFound": return true
		default: return false
	}
}

/** Each route's screen. */
const screen = (s: Native.H<never>, route: BotsRoute, now: string, page?: Page) =>
	BotsRoute.match(route, {
		Today: () => Today(s, { key: "today", props: { now, ...withPage(page) } }),
		Directory: () => Directory(s, { key: "bots", props: { now, ...withPage(page) } }),
		Schedule: () => ScheduleScreen(s, { key: "routines", props: { now, ...withPage(page) } }),
		Bot: ({ params }) => BotScreen(s, { key: `bot:${params.bot}`, props: { bot: params.bot, now } }),
		Routine: ({ params }) => RoutineScreen(s, { key: `routine:${params.routine}`, props: { bot: params.bot, routine: params.routine, now, ...withPage(page) } }),
		Report: ({ params }) => ReportScreen(s, { key: `report:${params.report}`, props: { report: params.report, ...withPage(page) } }),
		Memory: ({ params }) => Learned(s, { key: `memory:${params.bot}`, props: { bot: params.bot, show: "memory" } }),
		Skills: ({ params }) => Learned(s, { key: `skills:${params.bot}`, props: { bot: params.bot, show: "skills" } }),
		Team: ({ params }) => TeamScreen(s, { key: `team:${params.bot}`, props: { bot: params.bot } }),
		Secrets: ({ params }) => SecretsScreen(s, { key: `secrets:${params.bot}`, props: { bot: params.bot } }),
		Settings: ({ params }) => SettingsScreen(s, { key: `settings:${params.bot}`, props: { bot: params.bot } }),
		Channels: ({ params, search }) => ChannelsScreen(s, { key: `channels:${params.bot}:${search.thread ?? ""}`, props: { bot: params.bot, thread: search.thread ?? null } }),
		Group: ({ params }) => GroupScreen(s, { key: `group:${params.group}`, props: { group: params.group, now } }),
		Pages: () => PagesScreen(s, { key: "pages", props: { page: null, now, ...(page === undefined ? {} : { titlePage: page }) } }),
		Search: ({ search }) => SearchScreen(s, { key: "search", props: { query: search.q ?? "", now } }),
		Page: ({ params }) => PagesScreen(s, { key: `page:${params.page}`, props: { page: params.page, now, ...(page === undefined ? {} : { titlePage: page }) } }),
		// New bot and New group are sheets over the bots
		NewGroup: () => Directory(s, { key: "bots", props: { now, ...withPage(page) } }),
		Connections: () => ConnectionsScreen(s, { key: "connections", props: withPage(page) }),
		Usage: () => UsageScreen(s, { key: "usage", props: withPage(page) }),
		Members: () => MembersScreen(s, { key: "members", props: withPage(page) }),
		Activity: () => ActivityScreen(s, { key: "activity", props: {} }),
		ReviewSettings: () => AutoReviewScreen(s, { key: "review", props: {} }),
		PolicySettings: () => PolicyScreen(s, { key: "policy", props: {} }),
		Join: ({ params }) => JoinScreen(s, { key: `join:${params.code}`, props: { code: params.code } }),
		New: () => Directory(s, { key: "bots", props: { now, ...withPage(page) } }),
		NotFound: () => Today(s, { key: "today", props: { now, ...withPage(page) } }),
	})

/** What every screen needs, so the stack asks for all of it. */
type ScreenServices = ServicesOf<ReturnType<typeof screen>>

const BotsShell = Native.component({
	name: "BotsShell",
	props: Schema.Struct({ stack: RouterStack.Stack(BotsRoute) }),
	model: BotsModel,
	message: BotsMessage,
	reads: { theme: themeSource, locale: localeSource, layout: layoutSource },
	queries: {
		bots: { query: WatchBots, args: () => ({}) },
		waiting: { query: WatchWaiting, args: () => ({}) },
		groups: { query: WatchGroups, args: () => ({}) },
		// the records that head themselves, named in the bar as they scroll under it
		routines: { query: WatchRoutines, args: () => ({}) },
		reports: { query: WatchReports, args: () => ({}) },
		pages: { query: ListPages, args: () => ({}) },
	},
}).make({
	init: ($) => ({ stack: $.props.stack, now: sampleNow, drawer: false, creating: null, opened: 0 }),
	update: {
		// a link from the drawer closes it as the screen changes
		Navigated: ($, { navigation }) => $.evolve({ stack: (stack) => RouterStack.follow(BotsRoute, stack, navigation), drawer: false }),
		Ticked: ($, { now }) => $.evolve({ now }),
		ChangedDrawer: ($, { open }) => $.evolve({ drawer: open }),
		PressedBack: ($) => $.run(Router.Back.make().pipe(Command.asNoop)),
		// a place from the tab bar or the drawer takes the screen's place, so it has no way back
		Opened: ($, { href }) => Option.match(BotsRoute.parse(href), { onNone: () => $.model, onSome: (route) => $.evolve({ drawer: false }).run(switchTab(BotsRoute, route).pipe(Command.asNoop)) }),
		PressedNewBot: ($) => $.evolve({ creating: $.model.opened, opened: (n) => n + 1, drawer: false }),
		// a sheet a link opened goes back where the person was
		ClosedNewBot: ($) => (topOf($.model.stack)._tag === "New" ? $.evolve({ creating: null }).run(Router.Back.make().pipe(Command.asNoop)) : $.evolve({ creating: null })),
		CreatedBot: ($) => (topOf($.model.stack)._tag === "New" ? $.evolve({ creating: null }).run(Router.Back.make().pipe(Command.asNoop)) : $.evolve({ creating: null })),
		ClosedNewGroup: ($) => $.run(Router.Back.make().pipe(Command.asNoop)),
		CreatedGroup: ($, { group }) => $.run(Router.replace(BotsRoute, BotsRoute.Group({ params: { group } })).pipe(Command.asNoop)),
		PressedOpenBot: ($, { bot }) => $.run(push(BotsRoute.Bot({ params: { bot } }))),
	},
	subscriptions: ({ model }) => [
		RouterStack.subscription(BotsRoute, model.stack, (navigation) => BotsMessage.Navigated({ navigation })),
		clock((now) => BotsMessage.Ticked({ now })),
	],
	view: (h, model) => {
		const now = model.now
		const bots = AsyncResult.getOrElse(h.queries.bots, () => [])
		const waiting = AsyncResult.getOrElse(h.queries.waiting, () => []).length
		const groups = AsyncResult.getOrElse(h.queries.groups, () => [])
		const nameOf = (id: string) => bots.find((b) => b.id === id)?.name ?? "Bot"
		const titleOf = (route: BotsRoute) => {
			switch (route._tag) {
				case "Directory": return "Bots"
				case "Group": return groups.find((g) => g.id === route.params.group)?.name ?? "Group"
				case "Connections": return "Connections"
				case "Usage": return "Usage"
				case "Members": return "Members"
				case "Activity": return "Activity"
				case "ReviewSettings": return "Auto Review"
				case "PolicySettings": return "Policy"
				case "Join": return "Join"
				case "New": return "New bot"
				case "NewGroup": return "New group"
				case "Schedule": return "Routines"
				case "Pages": return "Pages"
				case "Search": return "Search"
				case "Page": return AsyncResult.getOrElse(h.queries.pages, () => []).find((p) => p.id === route.params.page)?.title ?? "Page"
				case "Routine": return AsyncResult.getOrElse(h.queries.routines, () => []).find((r) => r.id === route.params.routine)?.name ?? "Routine"
				case "Bot": return nameOf(route.params.bot)
				case "Report": return AsyncResult.getOrElse(h.queries.reports, () => []).find((r) => r.id === route.params.report)?.title ?? "Report"
				case "Memory": return `${nameOf(route.params.bot)}'s memory`
				case "Skills": return `${nameOf(route.params.bot)}'s skills`
				case "Team": return `${nameOf(route.params.bot)}'s team`
				case "Secrets": return `${nameOf(route.params.bot)}'s secrets`
				case "Settings": return `${nameOf(route.params.bot)}'s settings`
				case "Channels": return route.search.thread === undefined ? `${nameOf(route.params.bot)}'s channels` : "Thread"
				default: return "Today"
			}
		}
		const places: FrameSection = { items: [
			{ id: "today", label: "Today", href: todayHref(), icon: "sun", ...(waiting > 0 ? { count: waiting } : {}) },
			{ id: "bots", label: "Bots", href: directoryHref(), icon: "bot" },
			{ id: "routines", label: "Routines", href: scheduleHref(), icon: "clock" },
		] }
		const sections: ReadonlyArray<FrameSection> = [
			places,
			{ items: [{ id: "pages", label: "Pages", href: pagesHref(), icon: "doc" }, { id: "search", label: "Search past work", href: searchHref(), icon: "search" }, { id: "connections", label: "Connections", href: connectionsHref(), icon: "plug" }, { id: "usage", label: "Usage", href: usageHref(), icon: "chart" }, { id: "members", label: "Members", href: membersHref(), icon: "people" }, { id: "activity", label: "Activity", href: activityHref(), icon: "activity" }, { id: "review", label: "Auto Review", href: reviewHref(), icon: "lock" }, { id: "policy", label: "Policy", href: policyHref(), icon: "settings" }] },
			{ label: "Bots", items: bots.map((b) => ({ id: `bot:${b.id}`, label: b.name, href: botHref(b.id), icon: "bot" as const })) },
		]
		// a routine, a report or a kept page heads itself: the bar's title waits until that is under the bar
		const t = themeOf(h)
		const headed = (entry: RouterStack.Entry<BotsRoute>): Page | undefined => {
			switch (entry.route._tag) {
				case "Routine": return headedPage(entry, titleOf(entry.route), routineTitlePast(t))
				case "Report": return headedPage(entry, titleOf(entry.route), reportTitlePast(t))
				case "Page": return headedPage(entry, titleOf(entry.route), pastPageTitle(t, t.space.xl))
				default: return undefined
			}
		}
		// a first screen draws its large title and scrolls it away
		const pageFor = (entry: RouterStack.Entry<BotsRoute>): Page | undefined =>
			headed(entry) ?? (entry.id === model.stack[0]?.id && scrollsTitle(entry.route) ? pageOf(entry, titleOf(entry.route)) : undefined)
		const panes = stackPanes(h, {
			entries: model.stack,
			isRecord,
			screen: (s, entry): Native.NoTextInput<never, ScreenServices> => screen(s, entry.route, now, pageFor(entry)),
			empty: EmptyState(h, { title: "No bot open", hint: "Pick a bot or a report from the list." }),
		})
		const top = topOf(panes.list)
		// on a phone a bot's or a group's chat runs down to its composer, without the tabs under it
		const shown = topOf(model.stack)
		const composing = !sidebarShows(layoutOf(h)) && (shown._tag === "Bot" || shown._tag === "Group")
		return Toaster(h, {
			action: (toast) => (toast.id.startsWith("created:") ? { label: "Open", message: BotsMessage.PressedOpenBot({ bot: toast.id.slice("created:".length) }) } : undefined),
			// one view around the frame and the sheet, so the toaster sees what both need
			children: (toasts) => h.view.style({ flex: 1 }).children(
				AppFrame(h, {
					overlay: toasts,
					app: { name: company, mark: "B", href: todayHref() },
					sections,
					...(composing ? { bottomBar: true } : { tabBar: places.items }),
					current: currentLink(shown),
					title: titleOf(top),
					// a list's large title on a first screen; a record's own title on any
					page: panes.list.length === 1 ? pageFor(panes.list[0]!) : (panes.list.length === 0 ? undefined : headed(panes.list.at(-1)!)),
					account: { name: me.name, meta: company },
					navigate: (href) => BotsMessage.Opened({ href }),
					drawer: { open: model.drawer, onOpenChange: (open) => BotsMessage.ChangedDrawer({ open }) },
					...(panes.list.length > 1 ? { back: { onPress: BotsMessage.PressedBack() } } : {}),
					actions: Button(h, { label: "New bot", iconOnly: true, emphasis: "ghost", icon: Icon(h, "plus", 20), onPress: BotsMessage.PressedNewBot(), testID: "new-bot" }),
					main: panes.main,
					...(panes.detail === undefined ? {} : { detail: panes.detail, detailTitle: panes.record === undefined ? undefined : titleOf(panes.record) }),
				}),
				topOf(model.stack)._tag === "NewGroup" && NewGroup(h, {
					key: `new-group:${model.stack.at(-1)?.id ?? 0}`,
					props: {},
					onEmit: { Created: ({ group }) => BotsMessage.CreatedGroup({ group }), Closed: () => BotsMessage.ClosedNewGroup() },
				}),
				(model.creating !== null || topOf(model.stack)._tag === "New") && NewBot(h, {
					key: `new:${model.creating ?? `route-${model.stack.at(-1)?.id ?? 0}`}`,
					props: {},
					onEmit: { Created: () => BotsMessage.CreatedBot(), Closed: () => BotsMessage.ClosedNewBot() },
				}),
			),
		})
	},
})

const BotsNoDeps = Native.component({
	name: "BotConsoleNative",
	props: Schema.Struct({ stack: RouterStack.Stack(BotsRoute) }),
	model: Schema.Struct({}),
	message: Schema.Never,
}).make({
	init: () => ({}),
	update: ($) => $.model,
	view: (h) => ThemeProvider(h, { view: () => LayoutProvider(h, { view: () => BotsShell(h, { props: { stack: h.props.stack } }) }) }),
})

const services = Layer.mergeAll(
	SwitchTab.layer,
	splitPush(isRecord),
	WatchBots.layer, WatchGroups.layer, WatchReports.layer, WatchRoutines.layer, WatchWaiting.layer, WatchSession.layer, WatchGroupSession.layer, MessageGroup.layer, MarkGroupSeen.layer, MakeGroup.layer, ListMemory.layer, ListSkills.layer,
	MessageBot.layer, StopReply.layer, ChangeControl.layer, KeepControl.layer, AnswerAction.layer, MarkBotRead.layer, MarkReportRead.layer, ChangeRoutine.layer, ChangeWebhook.layer, ChangeAppEvent.layer, ChangeBotMemory.layer, ChangeBotSkill.layer, CreateBot.layer,
	ListPages.layer, ChangePage.layer, ListTeam.layer, ChangeTeam.layer, ListSecrets.layer, ChangeSecret.layer, ListAccounts.layer, ShareAccount.layer, ListTeamBots.layer, AddTeamBot.layer, ChangeSettings.layer, ChangeChannels.layer, SearchWork.layer, GetUsage.layer, GetMembers.layer, ChangeMembers.layer, GetInvitation.layer, JoinWorkspace.layer, GetBudgets.layer, SetLimit.layer, GetActivity.layer, WatchAutoReview.layer, ChangeAutoReview.layer, WatchPolicy.layer, ChangePolicy.layer, LinkCards.layer,
)

/** The root for a native entry: the stack comes from the Router the entry provides. */
export const BotConsoleNative = BotsNoDeps.pipe(Component.provide(services.pipe(Layer.provideMerge(BotsLive))))
