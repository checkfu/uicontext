import { Stack } from "@effect/ui-native/kit/Stack"
import * as Dimensions from "@effect/ui-native/kit/Dimensions"
import * as Native from "@effect/ui-native/Native"
import { Command, Component, Router, RouterStack, UiSchema } from "effect/ui"
import { Layer, Option, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { addDays } from "../../../dates/DateMath.ts"
import { AppFrame, type FrameSection } from "../../../native/AppFrame.ts"
import { LayoutProvider, layoutSource } from "../../../native/Layout.ts"
import { ThemeProvider, themeSource } from "../../../native/Theme.ts"
import { Toaster } from "../../../native/Toast.ts"
import { localeSource } from "../../../locale/key.ts"
import { clock, sampleNow } from "../../shared/clock.ts"
import { localDate } from "../components/format.ts"
import { company, me, type Notice } from "../domain/Dashboard.ts"
import { GetCustomer } from "../queries/GetCustomer.ts"
import { GetOverview } from "../queries/GetOverview.ts"
import { ListCustomers } from "../queries/ListCustomers.ts"
import { ListNotices } from "../queries/ListNotices.ts"
import { DashboardRoute } from "../routes.ts"
import { DashboardLive } from "../services/Dashboard.ts"
import { AddNote, RetryPayments } from "./commands.ts"
import { MarkRead } from "../writes.ts"
import { CustomerScreen } from "./screens/Customer.ts"
import { Customers } from "./screens/Customers.ts"
import { Notifications } from "./screens/Notifications.ts"
import { Overview } from "./screens/Overview.ts"

// The SaaS dashboard on a phone: a stack of screens over the same routes, queries and service as
// the browser's. The tab bar holds the overview, the accounts and the notifications; an account
// pushes over them, with its plan and invoices. Settings, docs and search stay in the browser for
// now, and billing on a phone is each account's own screen.

const DashboardMessage = UiSchema.TaggedEnum({
	Navigated: { navigation: RouterStack.Navigation(DashboardRoute) },
	Ticked: { now: Schema.String },
	Resized: { width: Schema.Number },
	ChangedDrawer: { open: Schema.Boolean },
	PressedBack: {},
	Opened: { href: Schema.String },
})

const DashboardModel = Schema.Struct({
	stack: RouterStack.Stack(DashboardRoute),
	now: Schema.String,
	/** the window's width in points; 0 off a device */
	width: Schema.Number,
	drawer: Schema.Boolean,
})

const push = (route: DashboardRoute) => Router.push(DashboardRoute, route).pipe(Command.asNoop)

const topOf = (stack: RouterStack.Stack<DashboardRoute>) => stack[stack.length - 1]!.route

/** The link a route lights up, in the drawer and the tab bar. */
const currentLink = (route: DashboardRoute): string | undefined => {
	switch (route._tag) {
		case "Customers": case "Customer": case "Billing": return "customers"
		case "Notifications": return "notifications"
		default: return "overview"
	}
}

const titleOf = (route: DashboardRoute): string => {
	switch (route._tag) {
		case "Customers": case "Billing": return "Accounts"
		case "Customer": return "Account"
		case "Notifications": return "Notifications"
		default: return "Overview"
	}
}

const DashboardShell = Native.component({
	name: "DashboardShell",
	props: Schema.Struct({ stack: RouterStack.Stack(DashboardRoute) }),
	model: DashboardModel,
	message: DashboardMessage,
	reads: { theme: themeSource, locale: localeSource, layout: layoutSource },
	queries: { notices: { query: ListNotices, args: () => ({}) } },
}).make({
	init: ($) => ({ stack: $.props.stack, now: sampleNow, width: 0, drawer: false }),
	update: {
		Navigated: ($, { navigation }) => $.evolve({ stack: (stack) => RouterStack.follow(DashboardRoute, stack, navigation), drawer: false }),
		Ticked: ($, { now }) => $.evolve({ now }),
		Resized: ($, { width }) => $.evolve({ width }),
		ChangedDrawer: ($, { open }) => $.evolve({ drawer: open }),
		PressedBack: ($) => $.run(Router.Back.make().pipe(Command.asNoop)),
		Opened: ($, { href }) => Option.match(DashboardRoute.parse(href), { onNone: () => $.model, onSome: (route) => $.evolve({ drawer: false }).run(push(route)) }),
	},
	subscriptions: ({ model }) => [
		RouterStack.subscription(DashboardRoute, model.stack, (navigation) => DashboardMessage.Navigated({ navigation })),
		clock((now) => DashboardMessage.Ticked({ now })),
		Dimensions.onChange(({ window }) => DashboardMessage.Resized({ width: window.width })),
	],
	view: (h, model) => {
		const top = topOf(model.stack)
		const today = localDate(model.now)
		const range = { start: addDays(today, -29), end: today }
		// off a device the window has no size; a phone's is about this wide
		const width = model.width > 0 ? model.width : 390
		const unread = AsyncResult.getOrElse(h.queries.notices, () => [] as ReadonlyArray<Notice>).filter((n) => !n.read).length
		const link = (route: DashboardRoute) => DashboardRoute.print(route)
		const places: FrameSection = { items: [
			{ id: "overview", label: "Overview", href: link(DashboardRoute.Overview()), icon: "chart" },
			{ id: "customers", label: "Accounts", href: link(DashboardRoute.Customers()), icon: "building" },
			{ id: "notifications", label: "Notifications", href: link(DashboardRoute.Notifications()), icon: "bell", ...(unread === 0 ? {} : { count: unread }) },
		] }
		return Toaster(h, {
			children: h.view.style({ flex: 1 }).children(
				AppFrame(h, {
					app: { name: company.name, mark: company.mark, href: link(DashboardRoute.Overview()) },
					sections: [places],
					tabBar: places.items,
					current: currentLink(top),
					title: titleOf(top),
					account: { name: me.name, meta: me.title },
					navigate: (href) => DashboardMessage.Opened({ href }),
					drawer: { open: model.drawer, onOpenChange: (open) => DashboardMessage.ChangedDrawer({ open }) },
					...(model.stack.length > 1 ? { back: { onPress: DashboardMessage.PressedBack() } } : {}),
					main: Stack(h, {
						entries: model.stack,
						screen: (s, { route }) =>
							DashboardRoute.match(route, {
								Overview: () => Overview(s, { key: "overview", props: { range, now: model.now, width } }),
								Customers: () => Customers(s, { key: "customers", props: {} }),
								Billing: () => Customers(s, { key: "customers", props: {} }),
								Customer: ({ params }) => CustomerScreen(s, { key: `customer:${params.id}`, props: { id: params.id, now: model.now } }),
								Notifications: () => Notifications(s, { key: "notifications", props: { now: model.now } }),
								// settings, docs and search stay in the browser for now
								Search: () => Overview(s, { key: "overview", props: { range, now: model.now, width } }),
								Docs: () => Overview(s, { key: "overview", props: { range, now: model.now, width } }),
								Settings: () => Overview(s, { key: "overview", props: { range, now: model.now, width } }),
								SettingsTab: () => Overview(s, { key: "overview", props: { range, now: model.now, width } }),
								NotFound: () => Overview(s, { key: "overview", props: { range, now: model.now, width } }),
							}),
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

const services = Layer.mergeAll(GetOverview.layer, ListCustomers.layer, GetCustomer.layer, ListNotices.layer, AddNote.layer, MarkRead.layer, RetryPayments.layer)

/** The root for a native entry: the stack comes from the Router the entry provides. */
export const DashboardNative = DashboardNoDeps.pipe(Component.provide(services.pipe(Layer.provideMerge(DashboardLive))))
