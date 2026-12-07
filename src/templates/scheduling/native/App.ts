import { Stack } from "@effect/ui-native/kit/Stack"
import * as Native from "@effect/ui-native/Native"
import { Command, Component, Router, RouterStack, UiSchema } from "effect/ui"
import { Layer, Option, Schema } from "effect"
import type * as View from "effect/ui/View"
import { AppFrame, type FrameSection } from "../../../native/AppFrame.ts"
import { ThemeProvider, themeSource } from "../../../native/Theme.ts"
import { Toaster } from "../../../native/Toast.ts"
import { clock, sampleNow } from "../../shared/clock.ts"
import { ListAvailability } from "../queries/ListAvailability.ts"
import { ListBookings } from "../queries/ListBookings.ts"
import { ListEvents } from "../queries/ListEvents.ts"
import { ListEventTypes } from "../queries/ListEventTypes.ts"
import { ListPeople } from "../queries/ListPeople.ts"
import { SchedulingRoute } from "../routes.ts"
import { SchedulingLive } from "../services/Scheduling.ts"
import { BookTime, CancelBooking, RescheduleBooking } from "./commands.ts"
import { Agenda } from "./screens/Agenda.ts"
import { AvailabilityScreen } from "./screens/Availability.ts"
import { Book } from "./screens/Book.ts"
import { BookingPages } from "./screens/BookingPages.ts"
import { Bookings } from "./screens/Bookings.ts"
import { Cancel } from "./screens/Cancel.ts"

// Scheduling on a phone: a stack of screens over the same routes, queries and service as the
// browser's. The tab bar holds your agenda, your booking pages and what people booked; a booking
// page, a move or a cancel pushes over them. Finding a time across people stays in the browser.

const SchedulingMessage = UiSchema.TaggedEnum({
	Navigated: { navigation: RouterStack.Navigation(SchedulingRoute) },
	Ticked: { now: Schema.String },
	ChangedDrawer: { open: Schema.Boolean },
	PressedBack: {},
	Opened: { href: Schema.String },
})

const SchedulingModel = Schema.Struct({
	stack: RouterStack.Stack(SchedulingRoute),
	now: Schema.String,
	drawer: Schema.Boolean,
})

const topOf = (stack: RouterStack.Stack<SchedulingRoute>) => stack[stack.length - 1]!.route

/** The link a route lights up, in the drawer and the tab bar. */
const currentLink = (route: SchedulingRoute): string | undefined => {
	switch (route._tag) {
		case "Calendar": case "FindTime": return "calendar"
		case "EventTypes": case "Book": return "pages"
		case "Bookings": case "Reschedule": case "Cancel": return "bookings"
		case "Availability": return "availability"
		default: return undefined
	}
}

const titleOf = (route: SchedulingRoute): string => {
	switch (route._tag) {
		case "EventTypes": return "Booking pages"
		case "Book": return "Book a time"
		case "Bookings": return "Bookings"
		case "Reschedule": return "Reschedule"
		case "Cancel": return "Cancel booking"
		case "Availability": return "Availability"
		default: return "Calendar"
	}
}

const link = (route: SchedulingRoute) => SchedulingRoute.print(route)

const places: FrameSection = { items: [
	{ id: "calendar", label: "Calendar", href: link(SchedulingRoute.Calendar()), icon: "calendar" },
	{ id: "pages", label: "Booking pages", href: link(SchedulingRoute.EventTypes()), icon: "globe" },
	{ id: "bookings", label: "Bookings", href: link(SchedulingRoute.Bookings()), icon: "check" },
] }

const sections: ReadonlyArray<FrameSection> = [
	places,
	{ label: "Settings", items: [{ id: "availability", label: "Availability", href: link(SchedulingRoute.Availability()), icon: "clock" }] },
]

/** Each route's screen. */
const screen = (s: Native.H<never>, route: SchedulingRoute, now: string) =>
	SchedulingRoute.match(route, {
		Calendar: () => Agenda(s, { key: "agenda", props: { now } }),
		// finding a time across people stays in the browser: a phone shows your agenda
		FindTime: () => Agenda(s, { key: "agenda", props: { now } }),
		EventTypes: () => BookingPages(s, { key: "pages", props: {} }),
		Availability: () => AvailabilityScreen(s, { key: "availability", props: {} }),
		Bookings: () => Bookings(s, { key: "bookings", props: { now } }),
		Book: ({ params }) => Book(s, { key: `book:${params.host}/${params.type}`, props: { target: { _tag: "Page", host: params.host, type: params.type }, now } }),
		Reschedule: ({ params }) => Book(s, { key: `move:${params.id}`, props: { target: { _tag: "Move", id: params.id }, now } }),
		Cancel: ({ params }) => Cancel(s, { key: `cancel:${params.id}`, props: { id: params.id } }),
		NotFound: () => Agenda(s, { key: "agenda", props: { now } }),
	})

/** What every screen needs, so the stack asks for all of it. */
type ServicesOf<C> = C extends View.Child<never, infer R> ? R : never
type ScreenServices = ServicesOf<ReturnType<typeof screen>>

const SchedulingShell = Native.component({
	name: "SchedulingShell",
	props: Schema.Struct({ stack: RouterStack.Stack(SchedulingRoute) }),
	model: SchedulingModel,
	message: SchedulingMessage,
	reads: { theme: themeSource },
}).make({
	init: ($) => ({ stack: $.props.stack, now: sampleNow, drawer: false }),
	update: {
		Navigated: ($, { navigation }) => $.evolve({ stack: (stack) => RouterStack.follow(SchedulingRoute, stack, navigation), drawer: false }),
		Ticked: ($, { now }) => $.evolve({ now }),
		ChangedDrawer: ($, { open }) => $.evolve({ drawer: open }),
		PressedBack: ($) => $.run(Router.Back.make().pipe(Command.asNoop)),
		Opened: ($, { href }) => Option.match(SchedulingRoute.parse(href), { onNone: () => $.model, onSome: (route) => $.evolve({ drawer: false }).run(Router.push(SchedulingRoute, route).pipe(Command.asNoop)) }),
	},
	subscriptions: ({ model }) => [
		RouterStack.subscription(SchedulingRoute, model.stack, (navigation) => SchedulingMessage.Navigated({ navigation })),
		clock((now) => SchedulingMessage.Ticked({ now })),
	],
	view: (h, model) => {
		const top = topOf(model.stack)
		return Toaster(h, {
			children: [
				AppFrame(h, {
					app: { name: "Cadence", mark: "C", href: link(SchedulingRoute.Calendar()) },
					sections,
					tabBar: places.items,
					current: currentLink(top),
					title: titleOf(top),
					navigate: (href) => SchedulingMessage.Opened({ href }),
					drawer: { open: model.drawer, onOpenChange: (open) => SchedulingMessage.ChangedDrawer({ open }) },
					...(model.stack.length > 1 ? { back: { onPress: SchedulingMessage.PressedBack() } } : {}),
					main: Stack(h, {
						entries: model.stack,
						screen: (s, { route }): Native.NoTextInput<never, ScreenServices> => screen(s, route, model.now),
					}),
				}),
			],
		})
	},
})

const SchedulingNoDeps = Native.component({
	name: "SchedulingNative",
	props: Schema.Struct({ stack: RouterStack.Stack(SchedulingRoute) }),
	model: Schema.Struct({}),
	message: Schema.Never,
}).make({
	init: () => ({}),
	update: ($) => $.model,
	view: (h) => ThemeProvider(h, { view: () => SchedulingShell(h, { props: { stack: h.props.stack } }) }),
})

const services = Layer.mergeAll(
	ListEvents.layer, ListEventTypes.layer, ListPeople.layer, ListAvailability.layer, ListBookings.layer,
	BookTime.layer, RescheduleBooking.layer, CancelBooking.layer,
)

/** The root for a native entry: the stack comes from the Router the entry provides. */
export const SchedulingNative = SchedulingNoDeps.pipe(Component.provide(services.pipe(Layer.provideMerge(SchedulingLive))))
