import { Stack } from "@effect/ui-native/kit/Stack"
import * as Native from "@effect/ui-native/Native"
import { Command, Component, Router, RouterStack, UiSchema } from "effect/ui"
import { Layer, Option, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { addDays } from "../../../dates/DateMath.ts"
import { AppFrame, type FrameSection } from "../../../native/AppFrame.ts"
import { headedPage, type Page, pageOf, pastPageTitle, withPage } from "../../../native/LargeTitle.ts"
import { LayoutProvider, layoutOf, layoutSource, pageWidth, screenTransition } from "../../../native/Layout.ts"
import { ThemeProvider, themeOf, themeSource } from "../../../native/Theme.ts"
import { Toaster } from "../../../native/Toast.ts"
import { localeSource } from "../../../locale/key.ts"
import { pushTo, topOf } from "../../../layout/stack.ts"
import { clock, sampleNow } from "../../shared/clock.ts"
import { localDate } from "../components/format.ts"
import { company, me, type Notice } from "../domain/Dashboard.ts"
import { GetCustomer } from "../queries/GetCustomer.ts"
import { GetOverview } from "../queries/GetOverview.ts"
import { GetSettings } from "../queries/GetSettings.ts"
import { ListCustomers } from "../queries/ListCustomers.ts"
import { ListNotices } from "../queries/ListNotices.ts"
import { DashboardRoute } from "../routes.ts"
import { DashboardLive } from "../services/Dashboard.ts"
import { AddNote, ChangeSettings, MarkRead, RetryPayments, SetCancelled } from "../writes.ts"
import { CustomerScreen } from "./screens/Customer.ts"
import { Customers } from "./screens/Customers.ts"
import { HelpScreen } from "./screens/Help.ts"
import { Notifications } from "./screens/Notifications.ts"
import { Overview, SyncOverview } from "./screens/Overview.ts"
import { SearchScreen } from "./screens/Search.ts"
import { BillingScreen } from "./screens/Billing.ts"
import { SettingsScreen } from "./screens/Settings.ts"

// The SaaS dashboard on a phone: a stack of screens over the same routes, queries and service as
// the browser's. The tab bar holds the overview, the accounts and the notifications; an account
// pushes over them, with its plan and invoices. The drawer adds billing and settings; docs and
// search stay in the browser for now.

const DashboardMessage = UiSchema.TaggedEnum({
	Navigated: { navigation: RouterStack.Navigation(DashboardRoute) },
	Ticked: { now: Schema.String },
	ChangedDrawer: { open: Schema.Boolean },
	PressedBack: {},
	Opened: { href: Schema.String },
})

const DashboardModel = Schema.Struct({
	stack: RouterStack.Stack(DashboardRoute),
	now: Schema.String,
	drawer: Schema.Boolean,
})

const push = pushTo(DashboardRoute)


/** The link a route lights up, in the drawer and the tab bar. */
const currentLink = (route: DashboardRoute): string | undefined => {
	switch (route._tag) {
		case "Customers": case "Customer": return "customers"
		case "Billing": return "billing"
		case "Settings": case "SettingsTab": return "settings"
		case "Notifications": return "notifications"
		case "Search": return "search"
		case "Docs": return "help"
		case "Overview": case "NotFound": return "overview"
		default: return undefined
	}
}

const titleOf = (route: DashboardRoute): string => {
	switch (route._tag) {
		case "Customers": return "Accounts"
		case "Billing": return "Billing"
		case "Search": return "Search"
		case "Docs": return "Help"
		case "Settings": case "SettingsTab": return "Settings"
		case "Customer": return "Account"
		case "Notifications": return "Notifications"
		default: return "Overview"
	}
}

/** The places whose screens draw their large title at the top of what they scroll. */
const scrollsTitle = (route: DashboardRoute) => {
	switch (route._tag) {
		case "Overview": case "Customers": case "Notifications": case "Search": case "Billing": case "Docs": case "Settings": case "SettingsTab": return true
		default: return false
	}
}

const DashboardShell = Native.component({
	name: "DashboardShell",
	props: Schema.Struct({ stack: RouterStack.Stack(DashboardRoute) }),
	model: DashboardModel,
	message: DashboardMessage,
	reads: { theme: themeSource, locale: localeSource, layout: layoutSource },
	queries: {
		notices: { query: ListNotices, args: () => ({}) },
		// the account on top heads its own page; the bar names it as that name scrolls under
		account: { query: GetCustomer, args: ({ model }) => {
			const route = model.stack.at(-1)?.route
			return route?._tag === "Customer" ? { id: route.params.id } : undefined
		} },
	},
}).make({
	init: ($) => ({ stack: $.props.stack, now: sampleNow, drawer: false }),
	update: {
		Navigated: ($, { navigation }) => $.evolve({ stack: (stack) => RouterStack.follow(DashboardRoute, stack, navigation), drawer: false }),
		Ticked: ($, { now }) => $.evolve({ now }),
		ChangedDrawer: ($, { open }) => $.evolve({ drawer: open }),
		PressedBack: ($) => $.run(Router.Back.make().pipe(Command.asNoop)),
		Opened: ($, { href }) => Option.match(DashboardRoute.parse(href), { onNone: () => $.model, onSome: (route) => $.evolve({ drawer: false }).run(push(route)) }),
	},
	subscriptions: ({ model }) => [
		RouterStack.subscription(DashboardRoute, model.stack, (navigation) => DashboardMessage.Navigated({ navigation })),
		clock((now) => DashboardMessage.Ticked({ now })),
	],
	view: (h, model) => {
		const top = topOf(model.stack)
		const today = localDate(model.now)
		const range = { start: addDays(today, -29), end: today }
		// the page's width: the screen's, less a sidebar beside it; off a device, about a phone's
		const layout = layoutOf(h)
		const width = layout.width > 0 ? pageWidth(layout, themeOf(h).density.sidebar) : 390
		const unread = AsyncResult.getOrElse(h.queries.notices, () => [] as ReadonlyArray<Notice>).filter((n) => !n.read).length
		const link = (route: DashboardRoute) => DashboardRoute.print(route)
		// an account heads its own page: the bar's title waits until that name is under the bar
		const account = AsyncResult.isSuccess(h.queries.account) ? h.queries.account.value.customer.name : undefined
		const nameOf = (route: DashboardRoute) => (route._tag === "Customer" ? (account ?? titleOf(route)) : titleOf(route))
		const headed = (entry: RouterStack.Entry<DashboardRoute>): Page | undefined =>
			entry.route._tag === "Customer" ? headedPage(entry, nameOf(entry.route), pastPageTitle(themeOf(h), themeOf(h).space.xl)) : undefined
		// a place at the bottom of the stack draws its large title and scrolls it away
		const pageFor = (entry: RouterStack.Entry<DashboardRoute>): Page | undefined =>
			headed(entry) ?? (entry.id === model.stack[0]?.id && scrollsTitle(entry.route) ? pageOf(entry, titleOf(entry.route), entry.route._tag === "Settings" || entry.route._tag === "SettingsTab" ? "grouped" : undefined) : undefined)
		const first = model.stack.length === 1 ? model.stack[0] : undefined
		const places: FrameSection = { items: [
			{ id: "overview", label: "Overview", href: link(DashboardRoute.Overview()), icon: "chart" },
			{ id: "customers", label: "Accounts", href: link(DashboardRoute.Customers()), icon: "building" },
			{ id: "notifications", label: "Notifications", href: link(DashboardRoute.Notifications()), icon: "bell", ...(unread === 0 ? {} : { count: unread }) },
		] }
		const workspace: FrameSection = { label: "Workspace", items: [
			{ id: "search", label: "Search", href: link(DashboardRoute.Search()), icon: "search" },
			{ id: "billing", label: "Billing", href: link(DashboardRoute.Billing()), icon: "bag" },
			{ id: "settings", label: "Settings", href: link(DashboardRoute.Settings()), icon: "settings" },
			{ id: "help", label: "Help", href: link(DashboardRoute.Docs()), icon: "doc" },
		] }
		return Toaster(h, {
			children: (toasts) => h.view.style({ flex: 1 }).children(
				AppFrame(h, {
					overlay: toasts,
					app: { name: company.name, mark: company.mark, href: link(DashboardRoute.Overview()) },
					sections: [places, workspace],
					tabBar: places.items,
					current: currentLink(top),
					title: nameOf(top),
					page: first !== undefined ? pageFor(first) : model.stack.length === 0 ? undefined : headed(model.stack.at(-1)!),
					account: { name: me.name, meta: me.title },
					navigate: (href) => DashboardMessage.Opened({ href }),
					drawer: { open: model.drawer, onOpenChange: (open) => DashboardMessage.ChangedDrawer({ open }) },
					...(model.stack.length > 1 ? { back: { onPress: DashboardMessage.PressedBack() } } : {}),
					main: Stack(h, {
						transition: screenTransition(h),
						entries: model.stack,
						screen: (s, entry) => {
							const page = pageFor(entry)
							return DashboardRoute.match(entry.route, {
								Overview: () => Overview(s, { key: "overview", props: { range, now: model.now, width, ...withPage(page) } }),
								Customers: () => Customers(s, { key: "customers", props: { ...withPage(page) } }),
								Billing: () => BillingScreen(s, { key: "billing", props: { ...withPage(page) } }),
								Customer: ({ params }) => CustomerScreen(s, { key: `customer:${params.id}`, props: { id: params.id, now: model.now, ...withPage(page) } }),
								Notifications: () => Notifications(s, { key: "notifications", props: { now: model.now, ...withPage(page) } }),
								Search: () => SearchScreen(s, { key: "search", props: { ...withPage(page) } }),
								Docs: () => HelpScreen(s, { key: "help", props: { ...withPage(page) } }),
								Settings: () => SettingsScreen(s, { key: "settings", props: { tab: null, now: model.now, ...withPage(page) } }),
								SettingsTab: ({ params }) => SettingsScreen(s, { key: "settings", props: { tab: params.tab, now: model.now, ...withPage(page) } }),
								NotFound: () => Overview(s, { key: "overview", props: { range, now: model.now, width } }),
							})
						},
					}),
				}),
			),
		})
	},
})

const DashboardNoDeps = Native.component({
	name: "SaasDashboardNative",
	props: Schema.Struct({ stack: RouterStack.Stack(DashboardRoute) }),
	model: Schema.Struct({}),
	message: Schema.Never,
}).make({
	init: () => ({}),
	update: ($) => $.model,
	view: (h) => ThemeProvider(h, { view: () => LayoutProvider(h, { view: () => DashboardShell(h, { props: { stack: h.props.stack } }) }) }),
})

const services = Layer.mergeAll(GetOverview.layer, ListCustomers.layer, GetCustomer.layer, ListNotices.layer, GetSettings.layer, AddNote.layer, MarkRead.layer, RetryPayments.layer, ChangeSettings.layer, SetCancelled.layer, SyncOverview.layer)

/** The root for a native entry: the stack comes from the Router the entry provides. */
export const DashboardNative = DashboardNoDeps.pipe(Component.provide(services.pipe(Layer.provideMerge(DashboardLive))))
