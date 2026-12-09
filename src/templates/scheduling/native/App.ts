import * as Native from "@effect/ui-native/Native"
import { Command, Component, Router, RouterStack, UiSchema } from "effect/ui"
import { Layer, Option, Schema } from "effect"
import { AppFrame, type FrameSection } from "../../../native/AppFrame.ts"
import { Button } from "../../../native/Button.ts"
import { EmptyState } from "../../../native/EmptyState.ts"
import { Icon } from "../../../native/Icon.ts"
import { type Page, pageOf, withPage } from "../../../native/LargeTitle.ts"
import { LayoutProvider, layoutSource, type ServicesOf, splitPush, stackPanes } from "../../../native/Layout.ts"
import { ThemeProvider, themeSource } from "../../../native/Theme.ts"
import { Toaster } from "../../../native/Toast.ts"
import { pushTo, topOf } from "../../../layout/stack.ts"
import { clock, sampleNow } from "../../shared/clock.ts"
import { ListAvailability } from "../queries/ListAvailability.ts"
import { ListBookings } from "../queries/ListBookings.ts"
import { ListEvents } from "../queries/ListEvents.ts"
import { ListEventTypes } from "../queries/ListEventTypes.ts"
import { ListPeople } from "../queries/ListPeople.ts"
import { SchedulingRoute } from "../routes.ts"
import { SchedulingLive } from "../services/Scheduling.ts"
import { UndoMove } from "./commands.ts"
import { Agenda } from "./screens/Agenda.ts"
import { AvailabilityScreen } from "./screens/Availability.ts"
import { Book } from "./screens/Book.ts"
import { BookingPages } from "./screens/BookingPages.ts"
import { Bookings } from "./screens/Bookings.ts"
import { Cancel } from "./screens/Cancel.ts"
import { FindTime } from "./screens/FindTime.ts"
import { NotFound } from "./screens/NotFound.ts"
import { BookTime, CancelBooking, MoveEvent, RemoveOccurrence, RescheduleBooking, SaveAvailability, SaveEventType, SaveOccurrence, ScheduleMeeting } from "../writes.ts"

// Scheduling on a phone: a stack of screens over the same routes, queries and service as the
// browser's. The tab bar holds your calendar, your booking pages and what people booked; the drawer
// adds finding a time with others and your hours. A booking page, a move or a cancel pushes over
// them. The toasts' Undo puts a moved event back. On a tablet the places sit in a sidebar, and held
// sideways a booking page or a booking's move opens beside its list.

const SchedulingMessage = UiSchema.TaggedEnum({
	Navigated: { navigation: RouterStack.Navigation(SchedulingRoute) },
	Ticked: { now: Schema.String },
	ChangedDrawer: { open: Schema.Boolean },
	PressedBack: {},
	Opened: { href: Schema.String },
	PressedFindTime: {},
	/** a toast's Undo: `moved:<key>` */
	PressedUndo: { toast: Schema.String },
})

/** The routes that open in the detail pane on a split screen. */
const isRecord = (route: SchedulingRoute) => route._tag === "Book" || route._tag === "Reschedule" || route._tag === "Cancel"

const SchedulingModel = Schema.Struct({
	stack: RouterStack.Stack(SchedulingRoute),
	now: Schema.String,
	drawer: Schema.Boolean,
})

const push = pushTo(SchedulingRoute)


/** The link a route lights up, in the drawer and the tab bar. */
const currentLink = (route: SchedulingRoute): string | undefined => {
	switch (route._tag) {
		case "Calendar": return "calendar"
		case "FindTime": return "find"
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
		case "FindTime": return "Find a time"
		case "NotFound": return "Not found"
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
	{ label: "Plan", items: [{ id: "find", label: "Find a time", href: link(SchedulingRoute.FindTime()), icon: "people" }] },
	{ label: "Settings", items: [{ id: "availability", label: "Availability", href: link(SchedulingRoute.Availability()), icon: "clock" }] },
]

/** The places whose screens draw their large title at the top of what they scroll. */
const scrollsTitle = (route: SchedulingRoute) => {
	switch (route._tag) {
		case "EventTypes": case "Bookings": case "FindTime": case "Availability": return true
		default: return false
	}
}

/** Each route's screen. */
const screen = (s: Native.H<never>, route: SchedulingRoute, now: string, page?: Page) =>
	SchedulingRoute.match(route, {
		Calendar: () => Agenda(s, { key: "agenda", props: { now } }),
		FindTime: () => FindTime(s, { key: "find", props: { now, ...withPage(page) } }),
		EventTypes: () => BookingPages(s, { key: "pages", props: { ...withPage(page) } }),
		Availability: () => AvailabilityScreen(s, { key: "availability", props: { now, ...withPage(page) } }),
		Bookings: () => Bookings(s, { key: "bookings", props: { now, ...withPage(page) } }),
		Book: ({ params }) => Book(s, { key: `book:${params.host}/${params.type}`, props: { target: { _tag: "Page", host: params.host, type: params.type }, now } }),
		Reschedule: ({ params }) => Book(s, { key: `move:${params.id}`, props: { target: { _tag: "Move", id: params.id }, now } }),
		Cancel: ({ params }) => Cancel(s, { key: `cancel:${params.id}`, props: { id: params.id } }),
		NotFound: () => NotFound(s),
	})

/** What every screen needs, so the stack asks for all of it. */
type ScreenServices = ServicesOf<ReturnType<typeof screen>>

const SchedulingShell = Native.component({
	name: "SchedulingShell",
	props: Schema.Struct({ stack: RouterStack.Stack(SchedulingRoute) }),
	model: SchedulingModel,
	message: SchedulingMessage,
	reads: { theme: themeSource, layout: layoutSource },
}).make({
	init: ($) => ({ stack: $.props.stack, now: sampleNow, drawer: false }),
	update: {
		Navigated: ($, { navigation }) => $.evolve({ stack: (stack) => RouterStack.follow(SchedulingRoute, stack, navigation), drawer: false }),
		Ticked: ($, { now }) => $.evolve({ now }),
		ChangedDrawer: ($, { open }) => $.evolve({ drawer: open }),
		PressedBack: ($) => $.run(Router.Back.make().pipe(Command.asNoop)),
		PressedFindTime: ($) => $.run(Router.push(SchedulingRoute, SchedulingRoute.FindTime()).pipe(Command.asNoop)),
		PressedUndo: ($, { toast }) => $.run(UndoMove.make({ key: toast.slice("moved:".length) })),
		Opened: ($, { href }) => Option.match(SchedulingRoute.parse(href), { onNone: () => $.model, onSome: (route) => $.evolve({ drawer: false }).run(push(route)) }),
	},
	subscriptions: ({ model }) => [
		RouterStack.subscription(SchedulingRoute, model.stack, (navigation) => SchedulingMessage.Navigated({ navigation })),
		clock((now) => SchedulingMessage.Ticked({ now })),
	],
	view: (h, model) => {
		// a place at the bottom of the stack draws its large title and scrolls it away
		const pageFor = (entry: RouterStack.Entry<SchedulingRoute>): Page | undefined =>
			entry.id === model.stack[0]?.id && scrollsTitle(entry.route) ? pageOf(entry, titleOf(entry.route)) : undefined
		const panes = stackPanes(h, {
			entries: model.stack,
			isRecord,
			lists: (route) => route._tag === "EventTypes" || route._tag === "Bookings",
			screen: (s, entry): Native.NoTextInput<never, ScreenServices> => screen(s, entry.route, model.now, pageFor(entry)),
			empty: EmptyState(h, { title: "Nothing open", hint: "Pick one from the list." }),
		})
		const top = topOf(panes.list)
		const first = panes.list.length === 1 ? panes.list[0] : undefined
		return Toaster(h, {
			action: (toast) => (toast.id.startsWith("moved:") ? { label: "Undo", message: SchedulingMessage.PressedUndo({ toast: toast.id }) } : undefined),
			children: (toasts) => [
				AppFrame(h, {
					overlay: toasts,
					app: { name: "Cadence", mark: "C", href: link(SchedulingRoute.Calendar()) },
					sections,
					tabBar: places.items,
					current: currentLink(topOf(model.stack)),
					title: titleOf(top),
					page: first === undefined ? undefined : pageFor(first),
					navigate: (href) => SchedulingMessage.Opened({ href }),
					drawer: { open: model.drawer, onOpenChange: (open) => SchedulingMessage.ChangedDrawer({ open }) },
					...(panes.list.length > 1 ? { back: { onPress: SchedulingMessage.PressedBack() } } : {}),
					...(top._tag === "Calendar" ? { actions: Button(h, { label: "Find a time", iconOnly: true, emphasis: "ghost", icon: Icon(h, "people", 20), onPress: SchedulingMessage.PressedFindTime(), testID: "find-time" }) } : {}),
					main: panes.main,
					...(panes.detail === undefined ? {} : { detail: panes.detail, detailTitle: panes.record === undefined ? undefined : titleOf(panes.record) }),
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
	view: (h) => ThemeProvider(h, { view: () => LayoutProvider(h, { view: () => SchedulingShell(h, { props: { stack: h.props.stack } }) }) }),
})

const services = Layer.mergeAll(
	splitPush(isRecord),
	ListEvents.layer, ListEventTypes.layer, ListPeople.layer, ListAvailability.layer, ListBookings.layer,
	BookTime.layer, RescheduleBooking.layer, CancelBooking.layer, MoveEvent.layer, UndoMove.layer, ScheduleMeeting.layer, SaveOccurrence.layer, RemoveOccurrence.layer, SaveAvailability.layer, SaveEventType.layer,
)

/** The root for a native entry: the stack comes from the Router the entry provides. */
export const SchedulingNative = SchedulingNoDeps.pipe(Component.provide(services.pipe(Layer.provideMerge(SchedulingLive))))
