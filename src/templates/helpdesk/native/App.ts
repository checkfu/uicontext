import * as Native from "@effect/ui-native/Native"
import { Command, Component, Router, RouterStack, UiSchema } from "effect/ui"
import { Layer, Option, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { AppFrame, type FrameSection } from "../../../native/AppFrame.ts"
import { EmptyState } from "../../../native/EmptyState.ts"
import { headedPage, type Page, pageOf, pastPageTitle, withPage } from "../../../native/LargeTitle.ts"
import { LayoutProvider, layoutSource, type ServicesOf, splitPush, stackPanes } from "../../../native/Layout.ts"
import { ThemeProvider, themeOf, themeSource } from "../../../native/Theme.ts"
import { Toaster } from "../../../native/Toast.ts"
import { localeSource } from "../../../locale/key.ts"
import { topOf, switchTab, SwitchTab } from "../../../layout/stack.ts"
import { clock, sampleNow } from "../../shared/clock.ts"
import { me, type QueueView, queueViews } from "../domain/Helpdesk.ts"
import { GetArticle } from "../queries/GetArticle.ts"
import { GetCustomer } from "../queries/GetCustomer.ts"
import { GetOrg } from "../queries/GetOrg.ts"
import { GetTicket } from "../queries/GetTicket.ts"
import { ListArticles } from "../queries/ListArticles.ts"
import { ListCustomers } from "../queries/ListCustomers.ts"
import { ListOrgs } from "../queries/ListOrgs.ts"
import { ListTickets } from "../queries/ListTickets.ts"
import { HelpdeskRoute, viewRoute } from "../routes.ts"
import { HelpdeskLive } from "../services/Helpdesk.ts"
import { EditTicket } from "./commands.ts"
import { GetSettings } from "../queries/GetSettings.ts"
import { ListFacts } from "../queries/ListFacts.ts"
import { ChangeSettings } from "../writes.ts"
import { ChangeTickets, MergeTickets, PostToTicket, RestoreTickets, UnmergeTicket, undoOf, unmergeOf } from "../components/commands.ts"
import { Articles, ArticleScreen } from "./screens/Articles.ts"
import { CustomerScreen, Customers } from "./screens/Customers.ts"
import { Orgs, OrgScreen } from "./screens/Orgs.ts"
import { Queue } from "./screens/Queue.ts"
import { Reports } from "./screens/Reports.ts"
import { SettingsScreen } from "./screens/Settings.ts"
import { TicketScreen } from "./screens/Ticket.ts"

// The helpdesk on a phone: a stack of screens over the same routes, queries and service as the
// browser's. The queue is the bottom screen and a ticket pushes over it; the tab bar holds the queue,
// your tickets and customers, and the drawer every view, organizations, articles, reports and settings.
// On a tablet the places sit in a sidebar, and held sideways a ticket opens beside the queue.

const HelpdeskMessage = UiSchema.TaggedEnum({
	Navigated: { navigation: RouterStack.Navigation(HelpdeskRoute) },
	Ticked: { now: Schema.String },
	ChangedDrawer: { open: Schema.Boolean },
	PressedBack: {},
	Opened: { href: Schema.String },
	/** a batch's or a merge's Undo: the tickets as they were, or the merged one back on its own */
	PressedUndo: { toast: Schema.String },
})

/** The routes that open in the detail pane on a split screen. */
const isRecord = (route: HelpdeskRoute) => !isPlace(route)

const HelpdeskModel = Schema.Struct({ stack: RouterStack.Stack(HelpdeskRoute), now: Schema.String, drawer: Schema.Boolean })


/** The screens the drawer and the tab bar open, as opposed to one record. */
const isPlace = (route: HelpdeskRoute) => ["Queue", "View", "Customers", "Orgs", "Articles", "Reports", "Settings", "SettingsTab", "NotFound"].includes(route._tag)

const isView = (view: string): view is QueueView => queueViews.some((v) => v.id === view)

/** The queue view a route shows: the first unless it names another. */
const viewOf = (route: HelpdeskRoute): QueueView => (route._tag === "View" && isView(route.params.view) ? route.params.view : "unassigned")

const currentLink = (route: HelpdeskRoute): string | undefined => {
	switch (route._tag) {
		case "Queue": case "View": return `view:${viewOf(route)}`
		case "Customers": case "Customer": return "customers"
		case "Orgs": case "Org": return "orgs"
		case "Articles": case "Article": return "articles"
		case "Reports": return "reports"
		case "Settings": case "SettingsTab": return "settings"
		default: return undefined
	}
}

const titleOf = (route: HelpdeskRoute): string => {
	switch (route._tag) {
		case "Ticket": return `#${route.params.id}`
		case "Customers": case "Customer": return "Customers"
		case "Orgs": case "Org": return "Organizations"
		case "Articles": case "Article": return "Articles"
		case "Reports": return "Reports"
		case "Settings": case "SettingsTab": return "Settings"
		case "NotFound": return "Not found"
		default: return "Tickets"
	}
}

/** The places whose screens draw their large title at the top of their list. */
const scrollsTitle = (route: HelpdeskRoute) => {
	switch (route._tag) {
		case "Queue": case "View": case "Customers": case "Orgs": case "Articles": case "Reports": case "Settings": case "SettingsTab": return true
		default: return false
	}
}

/** Each route's screen. */
const screen = (s: Native.H<never>, route: HelpdeskRoute, now: string, page?: Page) =>
	HelpdeskRoute.match(route, {
		Queue: () => Queue(s, { key: "queue", props: { view: "unassigned", now, ...withPage(page) } }),
		View: ({ params }) => Queue(s, { key: "queue", props: { view: isView(params.view) ? params.view : "unassigned", now, ...withPage(page) } }),
		Ticket: ({ params }) => TicketScreen(s, { key: `ticket:${params.id}`, props: { id: params.id, now } }),
		Customers: () => Customers(s, { key: "customers", props: { ...withPage(page) } }),
		Customer: ({ params }) => CustomerScreen(s, { key: `customer:${params.id}`, props: { id: params.id, ...withPage(page) } }),
		Orgs: () => Orgs(s, { key: "orgs", props: { ...withPage(page) } }),
		Org: ({ params }) => OrgScreen(s, { key: `org:${params.id}`, props: { id: params.id, ...withPage(page) } }),
		Articles: () => Articles(s, { key: "articles", props: { ...withPage(page) } }),
		Article: ({ params }) => ArticleScreen(s, { key: `article:${params.id}`, props: { id: params.id, now, ...withPage(page) } }),
		Reports: () => Reports(s, { key: "reports", props: { now, ...withPage(page) } }),
		Settings: () => SettingsScreen(s, { key: "settings", props: { tab: null, ...withPage(page) } }),
		SettingsTab: ({ params }) => SettingsScreen(s, { key: "settings", props: { tab: params.tab, ...withPage(page) } }),
		NotFound: () => s.view.key("missing").style({ flex: 1 }).children(EmptyState(s, { title: "This page isn't here", hint: "Open the queue from the menu." })),
	})

/** What every screen needs, so the stack asks for all of it. */
type ScreenServices = ServicesOf<ReturnType<typeof screen>>

const HelpdeskShell = Native.component({
	name: "HelpdeskShell",
	props: Schema.Struct({ stack: RouterStack.Stack(HelpdeskRoute) }),
	model: HelpdeskModel,
	message: HelpdeskMessage,
	reads: { theme: themeSource, locale: localeSource, layout: layoutSource },
	// the records that head themselves, named in the bar as they scroll under it
	queries: {
		customers: { query: ListCustomers, args: () => ({}) },
		orgs: { query: ListOrgs, args: () => ({}) },
		articles: { query: ListArticles, args: () => ({}) },
	},
}).make({
	init: ($) => ({ stack: $.props.stack, now: sampleNow, drawer: false }),
	update: {
		// a link from the drawer closes it as the screen changes
		Navigated: ($, { navigation }) => $.evolve({ stack: (stack) => RouterStack.follow(HelpdeskRoute, stack, navigation), drawer: false }),
		Ticked: ($, { now }) => $.evolve({ now }),
		ChangedDrawer: ($, { open }) => $.evolve({ drawer: open }),
		PressedBack: ($) => $.run(Router.Back.make().pipe(Command.asNoop)),
		PressedUndo: ($, { toast }) => {
			const tickets = undoOf(toast)
			if (tickets !== undefined) return $.run(RestoreTickets.make({ tickets }).pipe(Command.afterRefetch("3 seconds")))
			const from = unmergeOf(toast)
			return from === undefined ? $.model : $.run(UnmergeTicket.make({ from }).pipe(Command.afterRefetch("3 seconds")))
		},
		// a place from the drawer or the tab bar takes the bottom screen's place; over a record it pushes
		Opened: ($, { href }) => Option.match(HelpdeskRoute.parse(href), {
			onNone: () => $.model,
			onSome: (route) => $.evolve({ drawer: false }).run(switchTab(HelpdeskRoute, route).pipe(Command.asNoop)),
		}),
	},
	subscriptions: ({ model }) => [
		RouterStack.subscription(HelpdeskRoute, model.stack, (navigation) => HelpdeskMessage.Navigated({ navigation })),
		clock((now) => HelpdeskMessage.Ticked({ now })),
	],
	view: (h, model) => {
		// a customer, an organization or an article goes by its own name
		const named = (route: HelpdeskRoute): string | undefined =>
			route._tag === "Customer" ? AsyncResult.getOrElse(h.queries.customers, () => []).find((c) => c.id === route.params.id)?.name
				: route._tag === "Org" ? AsyncResult.getOrElse(h.queries.orgs, () => []).find((o) => o.id === route.params.id)?.name
					: route._tag === "Article" ? AsyncResult.getOrElse(h.queries.articles, () => []).find((a) => a.id === route.params.id)?.title
						: undefined
		const nameOf = (route: HelpdeskRoute) => named(route) ?? titleOf(route)
		// and heads its own screen: the bar's title waits until that title is under the bar
		const t = themeOf(h)
		const headed = (entry: RouterStack.Entry<HelpdeskRoute>): Page | undefined =>
			entry.route._tag === "Customer" || entry.route._tag === "Org" || entry.route._tag === "Article" ? headedPage(entry, nameOf(entry.route), pastPageTitle(t, t.space.xl)) : undefined
		// a place at the bottom of the stack draws its large title and scrolls it away
		const pageFor = (entry: RouterStack.Entry<HelpdeskRoute>): Page | undefined =>
			headed(entry) ?? (entry.id === model.stack[0]?.id && scrollsTitle(entry.route) ? pageOf(entry, titleOf(entry.route), entry.route._tag === "Settings" || entry.route._tag === "SettingsTab" ? "grouped" : undefined) : undefined)
		const panes = stackPanes(h, {
			entries: model.stack,
			isRecord,
			// reports and settings need the whole width
			lists: (route) => route._tag !== "Reports" && route._tag !== "Settings" && route._tag !== "SettingsTab",
			screen: (s, entry): Native.NoTextInput<never, ScreenServices> => screen(s, entry.route, model.now, pageFor(entry)),
			empty: EmptyState(h, { title: "No ticket open", hint: "Pick one from the list." }),
		})
		const top = topOf(panes.list)
		const first = panes.list.length === 1 ? panes.list[0] : undefined
		const link = (route: HelpdeskRoute) => HelpdeskRoute.print(route)
		const view = (id: QueueView) => ({ id: `view:${id}`, label: queueViews.find((v) => v.id === id)!.label, href: link(viewRoute(id)) })
		const tabs: FrameSection = { items: [
			{ ...view("unassigned"), icon: "inbox" },
			{ ...view("mine"), icon: "person" },
			{ id: "customers", label: "Customers", href: link(HelpdeskRoute.Customers()), icon: "people" },
		] }
		const sections: ReadonlyArray<FrameSection> = [
			tabs,
			{ label: "Views", items: queueViews.filter((v) => v.id !== "unassigned" && v.id !== "mine").map((v) => ({ ...view(v.id), icon: "filter" })) },
			{ items: [
				{ id: "orgs", label: "Organizations", href: link(HelpdeskRoute.Orgs()), icon: "building" },
				{ id: "articles", label: "Articles", href: link(HelpdeskRoute.Articles()), icon: "doc" },
				{ id: "reports", label: "Reports", href: link(HelpdeskRoute.Reports()), icon: "chart" },
				{ id: "settings", label: "Settings", href: link(HelpdeskRoute.Settings()), icon: "settings" },
			] },
		]
		return Toaster(h, {
			// batches and merges are undone from here, after the screen that made them is gone
			action: (toast) => (undoOf(toast.id) === undefined && unmergeOf(toast.id) === undefined ? undefined : { label: "Undo", message: HelpdeskMessage.PressedUndo({ toast: toast.id }) }),
			children: (toasts) => h.view.style({ flex: 1 }).children(
				AppFrame(h, {
					overlay: toasts,
					app: { name: "Fernhill Support", mark: "F", href: link(HelpdeskRoute.Queue()) },
					sections,
					tabBar: tabs.items,
					current: currentLink(topOf(model.stack)),
					title: nameOf(top),
					// a list's large title on a first screen; a record's own title on any
					page: first !== undefined ? pageFor(first) : panes.list.length === 0 ? undefined : headed(panes.list.at(-1)!),
					account: { name: me.name, meta: me.email },
					navigate: (href) => HelpdeskMessage.Opened({ href }),
					drawer: { open: model.drawer, onOpenChange: (open) => HelpdeskMessage.ChangedDrawer({ open }) },
					...(panes.list.length > 1 ? { back: { onPress: HelpdeskMessage.PressedBack() } } : {}),
					main: panes.main,
					...(panes.detail === undefined ? {} : { detail: panes.detail, detailTitle: panes.record === undefined ? undefined : nameOf(panes.record) }),
				}),
			),
		})
	},
})

const HelpdeskNoDeps = Native.component({
	name: "HelpdeskNative",
	props: Schema.Struct({ stack: RouterStack.Stack(HelpdeskRoute) }),
	model: Schema.Struct({}),
	message: Schema.Never,
}).make({
	init: () => ({}),
	update: ($) => $.model,
	view: (h) => ThemeProvider(h, { view: () => LayoutProvider(h, { view: () => HelpdeskShell(h, { props: { stack: h.props.stack } }) }) }),
})

const services = Layer.mergeAll(splitPush(isRecord), SwitchTab.layer, ListTickets.layer, GetTicket.layer, ListCustomers.layer, GetCustomer.layer, ListOrgs.layer, GetOrg.layer, ListArticles.layer, GetArticle.layer, GetSettings.layer, ListFacts.layer, EditTicket.layer, PostToTicket.layer, ChangeSettings.layer, ChangeTickets.layer, RestoreTickets.layer, MergeTickets.layer, UnmergeTicket.layer)

/** The root for a native entry: the stack comes from the Router the entry provides. */
export const HelpdeskNative = HelpdeskNoDeps.pipe(Component.provide(services.pipe(Layer.provideMerge(HelpdeskLive))))
