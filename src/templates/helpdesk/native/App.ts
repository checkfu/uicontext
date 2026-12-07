import { Stack } from "@effect/ui-native/kit/Stack"
import * as Native from "@effect/ui-native/Native"
import { Command, Component, Router, RouterStack, UiSchema } from "effect/ui"
import { Layer, Option, Schema } from "effect"
import { AppFrame, type FrameSection } from "../../../native/AppFrame.ts"
import { ThemeProvider, themeSource } from "../../../native/Theme.ts"
import { Toaster } from "../../../native/Toast.ts"
import { localeSource } from "../../../locale/key.ts"
import { clock, sampleNow } from "../../shared/clock.ts"
import { me, type QueueView, queueViews } from "../domain/Helpdesk.ts"
import { GetCustomer } from "../queries/GetCustomer.ts"
import { GetTicket } from "../queries/GetTicket.ts"
import { ListCustomers } from "../queries/ListCustomers.ts"
import { ListTickets } from "../queries/ListTickets.ts"
import { HelpdeskRoute, viewRoute } from "../routes.ts"
import { HelpdeskLive } from "../services/Helpdesk.ts"
import { EditTicket, PostToTicket } from "./commands.ts"
import { CustomerScreen, Customers } from "./screens/Customers.ts"
import { Queue } from "./screens/Queue.ts"
import { TicketScreen } from "./screens/Ticket.ts"

// The helpdesk on a phone: a stack of screens over the same routes, queries and service as the
// browser's. The queue is the bottom screen and a ticket pushes over it; the tab bar holds the queue,
// your tickets and customers, and the drawer every view.

const HelpdeskMessage = UiSchema.TaggedEnum({
	Navigated: { navigation: RouterStack.Navigation(HelpdeskRoute) },
	Ticked: { now: Schema.String },
	ChangedDrawer: { open: Schema.Boolean },
	PressedBack: {},
	Opened: { href: Schema.String },
})

const HelpdeskModel = Schema.Struct({ stack: RouterStack.Stack(HelpdeskRoute), now: Schema.String, drawer: Schema.Boolean })

const topOf = (stack: RouterStack.Stack<HelpdeskRoute>) => stack[stack.length - 1]!.route

const isView = (view: string): view is QueueView => queueViews.some((v) => v.id === view)

/** The queue view a route shows; a route the phone doesn't draw yet shows the first. */
const viewOf = (route: HelpdeskRoute): QueueView => (route._tag === "View" && isView(route.params.view) ? route.params.view : "unassigned")

const currentLink = (route: HelpdeskRoute): string | undefined => {
	switch (route._tag) {
		case "Queue": case "View": return `view:${viewOf(route)}`
		case "Customers": case "Customer": return "customers"
		default: return undefined
	}
}

const titleOf = (route: HelpdeskRoute): string => {
	switch (route._tag) {
		case "Ticket": return `#${route.params.id}`
		case "Customers": case "Customer": return "Customers"
		default: return "Tickets"
	}
}

const HelpdeskShell = Native.component({
	name: "HelpdeskShell",
	props: Schema.Struct({ stack: RouterStack.Stack(HelpdeskRoute) }),
	model: HelpdeskModel,
	message: HelpdeskMessage,
	reads: { theme: themeSource, locale: localeSource },
}).make({
	init: ($) => ({ stack: $.props.stack, now: sampleNow, drawer: false }),
	update: {
		// a link from the drawer closes it as the screen changes
		Navigated: ($, { navigation }) => $.evolve({ stack: (stack) => RouterStack.follow(HelpdeskRoute, stack, navigation), drawer: false }),
		Ticked: ($, { now }) => $.evolve({ now }),
		ChangedDrawer: ($, { open }) => $.evolve({ drawer: open }),
		PressedBack: ($) => $.run(Router.Back.make().pipe(Command.asNoop)),
		Opened: ($, { href }) => Option.match(HelpdeskRoute.parse(href), { onNone: () => $.model, onSome: (route) => $.evolve({ drawer: false }).run(Router.push(HelpdeskRoute, route).pipe(Command.asNoop)) }),
	},
	subscriptions: ({ model }) => [
		RouterStack.subscription(HelpdeskRoute, model.stack, (navigation) => HelpdeskMessage.Navigated({ navigation })),
		clock((now) => HelpdeskMessage.Ticked({ now })),
	],
	view: (h, model) => {
		const top = topOf(model.stack)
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
		]
		return Toaster(h, {
			children: [
				AppFrame(h, {
					app: { name: "Fernhill Support", mark: "F", href: link(HelpdeskRoute.Queue()) },
					sections,
					tabBar: tabs.items,
					current: currentLink(top),
					title: titleOf(top),
					account: { name: me.name, meta: me.email },
					navigate: (href) => HelpdeskMessage.Opened({ href }),
					drawer: { open: model.drawer, onOpenChange: (open) => HelpdeskMessage.ChangedDrawer({ open }) },
					...(model.stack.length > 1 ? { back: { onPress: HelpdeskMessage.PressedBack() } } : {}),
					main: Stack(h, {
						entries: model.stack,
						screen: (s, { route }) =>
							HelpdeskRoute.match(route, {
								Queue: () => Queue(s, { key: "queue", props: { view: "unassigned", now: model.now } }),
								View: ({ params }) => Queue(s, { key: "queue", props: { view: isView(params.view) ? params.view : "unassigned", now: model.now } }),
								Ticket: ({ params }) => TicketScreen(s, { key: `ticket:${params.id}`, props: { id: params.id, now: model.now } }),
								Customers: () => Customers(s, { key: "customers", props: {} }),
								Customer: ({ params }) => CustomerScreen(s, { key: `customer:${params.id}`, props: { id: params.id } }),
								// organizations, articles, reports and settings stay in the browser for now: a phone shows the queue
								Orgs: () => Queue(s, { key: "queue", props: { view: "unassigned", now: model.now } }),
								Org: () => Queue(s, { key: "queue", props: { view: "unassigned", now: model.now } }),
								Articles: () => Queue(s, { key: "queue", props: { view: "unassigned", now: model.now } }),
								Article: () => Queue(s, { key: "queue", props: { view: "unassigned", now: model.now } }),
								Reports: () => Queue(s, { key: "queue", props: { view: "unassigned", now: model.now } }),
								Settings: () => Queue(s, { key: "queue", props: { view: "unassigned", now: model.now } }),
								SettingsTab: () => Queue(s, { key: "queue", props: { view: "unassigned", now: model.now } }),
								NotFound: () => Queue(s, { key: "queue", props: { view: "unassigned", now: model.now } }),
							}),
					}),
				}),
			],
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
	view: (h) => ThemeProvider(h, { view: () => HelpdeskShell(h, { props: { stack: h.props.stack } }) }),
})

const services = Layer.mergeAll(ListTickets.layer, GetTicket.layer, ListCustomers.layer, GetCustomer.layer, EditTicket.layer, PostToTicket.layer)

/** The root for a native entry: the stack comes from the Router the entry provides. */
export const HelpdeskNative = HelpdeskNoDeps.pipe(Component.provide(services.pipe(Layer.provideMerge(HelpdeskLive))))
