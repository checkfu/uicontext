import { Command, Component, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Effect, Layer, Option, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import * as Agent from "../../agent/Agent.ts"
import { EmptyState } from "../../States.ts"
import { millis } from "../../schedule/Events.ts"
import { sx } from "../../Sx.ts"
import { Toaster } from "../../Toast.ts"
import { clock, sampleNow } from "../shared/clock.ts"
import { AppFrame, frame, PageBar } from "../../AppFrame.ts"
import { followLinks, inMemory } from "../shared/links.ts"
import { BookingTag, CalendarTag, me } from "./domain/Scheduling.ts"
import { AvailabilityPage } from "./pages/availability/AvailabilityPage.ts"
import { BookPage } from "./pages/book/BookPage.ts"
import { EventTypesPage } from "./pages/booking/EventTypesPage.ts"
import { BookingsPage } from "./pages/bookings/BookingsPage.ts"
import { CancelPage } from "./pages/bookings/CancelPage.ts"
import { ReschedulePage } from "./pages/bookings/ReschedulePage.ts"
import { CalendarPage } from "./pages/CalendarPage.ts"
import { FindTimePage } from "./pages/find/FindTimePage.ts"
import { ListBookings } from "./queries/ListBookings.ts"
import { ListPeople } from "./queries/ListPeople.ts"
import { isPublic, SchedulingRoute, SIDEBAR } from "./routes.ts"
import { Scheduling, SchedulingFixture, SchedulingLive } from "./services/Scheduling.ts"
import { localeSource } from "../../Locale.ts"

// The scheduling app's root: it holds the route and the clock, draws the frame (the calendar,
// finding a time, bookings and booking settings in the sidebar) and picks the page. Public pages, a
// booking link and its reschedule and cancel links, draw without the sidebar. It owns the
// `Scheduling` service's lifetime and the toasts, so "Moved “Stand-up” · Undo" survives a page
// change. `SchedulingApp` reads the route from the Router you provide (main.ts provides the
// browser's); `SchedulingTemplate` brings its own in-memory Router.

export const SchedulingMessage = UiSchema.TaggedEnum({
	ChangedRoute: { route: SchedulingRoute },
	Ticked: { now: Schema.String },
	FollowedLink: { href: Schema.String },
	/** a toast's Undo: the key the service gave the change */
	UndidChange: { key: Schema.String },
	/** an agent opens a screen by name */
	RequestedOpenScreen: { screen: Schema.Literals(["calendar", "find-a-time", "booking", "availability", "bookings"]) },
	/** an agent opens a booking page by its host and link */
	RequestedOpenBookingPage: { host: Schema.String, type: Schema.String },
})

/** Puts the events a change touched back after an Undo. */
export class UndoCalendarChange extends Command.Service<UndoCalendarChange>()("scheduling/UndoCalendarChange", {
	args: { key: Schema.String },
	invalidates: () => [CalendarTag, BookingTag],
}) {
	static readonly layer = this.toLayer(Scheduling.useSync((s) => ({ key }) => Effect.ignore(s.undo(key))))
}

const SchedulingModel = Schema.Struct({ route: SchedulingRoute, now: Schema.String })
type SchedulingModel = typeof SchedulingModel.Type

const FollowLinks = followLinks("Scheduling/FollowLinks", SchedulingRoute, (href) => SchedulingMessage.FollowedLink({ href }))
const push = (route: SchedulingRoute) => Router.push(SchedulingRoute, route).pipe(Command.asNoop)

const screens = {
	calendar: SchedulingRoute.Calendar(), "find-a-time": SchedulingRoute.FindTime(), booking: SchedulingRoute.EventTypes(),
	availability: SchedulingRoute.Availability(), bookings: SchedulingRoute.Bookings(),
} as const

const SchedulingAgent = Agent.contract({
	component: "Scheduling",
	message: SchedulingMessage,
	id: () => "scheduling",
	label: () => "Scheduling",
	snapshot: {
		schema: Schema.Struct({ page: Schema.String, path: Schema.String }),
		from: (model: SchedulingModel) => ({ page: model.route._tag, path: SchedulingRoute.print(model.route) }),
	},
	actions: {
		RequestedOpenScreen: { description: "Open a screen: calendar, find-a-time, booking (booking pages), availability or bookings" },
		RequestedOpenBookingPage: { description: "Open a public booking page by its host's id and its link, such as esther and intro" },
	},
})

const currentOf = (route: SchedulingRoute): string | undefined => {
	switch (route._tag) {
		case "Calendar": return "calendar"
		case "FindTime": return "find"
		case "EventTypes": return "types"
		case "Availability": return "availability"
		case "Bookings": return "bookings"
		default: return undefined
	}
}

export const SchedulingNoDeps = Html.component({
	name: "Scheduling",
	props: Schema.Struct({
		route: Schema.optional(SchedulingRoute),
		account: Schema.optional(Schema.Struct({ name: Schema.String, meta: Schema.String })),
		/** the sample to start from, for a preview: the stress case or an empty workspace */
		fixture: Schema.optional(Schema.Literals(["sample", "worst", "empty"])),
	}),
	model: SchedulingModel,
	message: SchedulingMessage,
	reads: { locale: localeSource },
	queries: {
		people: { query: ListPeople, args: () => ({}) },
		bookings: { query: ListBookings, args: () => ({}) },
	},
}).make({
	init: ($) => ({ route: $.props.route ?? SchedulingRoute.Calendar(), now: sampleNow }),
	subscriptions: ($) => [
		Router.subscription(SchedulingRoute, $.model.route, (route) => SchedulingMessage.ChangedRoute({ route })),
		clock((now) => SchedulingMessage.Ticked({ now })),
		SchedulingAgent($),
	],
	update: {
		ChangedRoute: ($, { route }) => $.evolve({ route }),
		Ticked: ($, { now }) => $.evolve({ now }),
		FollowedLink: ($, { href }) => Option.match(SchedulingRoute.parse(href), { onNone: () => $.model, onSome: (route) => $.run(push(route)) }),
		UndidChange: ($, { key }) => $.run(UndoCalendarChange.make({ key }).pipe(Command.afterRefetch("3 seconds"))),
		RequestedOpenScreen: ($, { screen }) => $.run(push(screens[screen])),
		RequestedOpenBookingPage: ($, { host, type }) => $.run(push(SchedulingRoute.Book({ params: { host, type } }))),
	},
	view: (h, { route, now }) => {
		const people = AsyncResult.getOrElse(h.queries.people, () => [])
		const upcoming = AsyncResult.isSuccess(h.queries.bookings)
			? h.queries.bookings.value.filter((b) => b.host === me && b.status === "confirmed" && millis(b.end) >= millis(now)).length
			: undefined
		const me_ = people.find((p) => p.id === me)
		const home = SchedulingRoute.print(SchedulingRoute.Calendar())
		const page = SchedulingRoute.match(route, {
			Calendar: () => CalendarPage(h, { key: "calendar", props: { now } }),
			FindTime: () => FindTimePage(h, { key: "find", props: { now } }),
			EventTypes: () => EventTypesPage(h, { key: "types", props: {} }),
			Availability: () => AvailabilityPage(h, { key: "availability", props: { now } }),
			Bookings: () => BookingsPage(h, { key: "bookings", props: { now } }),
			Book: (r) => BookPage(h, { key: SchedulingRoute.printPath(r), props: { host: r.params.host, type: r.params.type, now } }),
			Reschedule: (r) => ReschedulePage(h, { key: SchedulingRoute.printPath(r), props: { id: r.params.id, now } }),
			Cancel: (r) => CancelPage(h, { key: SchedulingRoute.printPath(r), props: { id: r.params.id, now } }),
			NotFound: () => h.div.attrs(sx(frame.page)).children(PageBar(h, { sidebarId: SIDEBAR, trail: [{ label: "Not found" }] }), EmptyState(h, {
				headingLevel: 2, title: "Page not found", hint: "This link doesn't match a page here.",
				actions: [h.a.attrs({ href: home }).children("Go to the calendar")],
			})),
		})
		const link = (id: string, label: string, target: SchedulingRoute, icon: "calendar" | "search" | "clock" | "inbox" | "people", count?: number) =>
			({ id, label, href: SchedulingRoute.print(target), icon, count })
		return h.div.attrs(sx(frame.root)).onMount(FollowLinks()).children(Toaster(h, {
			style: frame.root,
			action: (toast) => {
				const [kind, key] = toast.id.split("|")
				return kind === "changed" && key !== undefined ? { label: "Undo", message: SchedulingMessage.UndidChange({ key }) } : undefined
			},
			children: [isPublic(route)
				? h.div.attrs(sx(frame.root, frame.scroll)).children(page)
				: AppFrame(h, {
					sidebarId: SIDEBAR,
					app: { name: "Cadence", mark: "C", href: home },
					agentId: "scheduling-shell",
					account: h.props.account ?? { name: me_?.name ?? "Esther Mwangi", meta: me_?.title ?? "" },
					current: currentOf(route),
					sections: [
						{ items: [
							link("calendar", "Calendar", SchedulingRoute.Calendar(), "calendar"),
							link("find", "Find a time", SchedulingRoute.FindTime(), "search"),
						] },
						{ label: "Booking", items: [
							link("bookings", "Bookings", SchedulingRoute.Bookings(), "inbox", upcoming),
							link("types", "Booking pages", SchedulingRoute.EventTypes(), "people"),
							link("availability", "Availability", SchedulingRoute.Availability(), "clock"),
						] },
					],
					main: page,
				})],
		}))
	},
})

/** The root for a browser entry: the route comes from the Router the entry provides. */
export const SchedulingApp = SchedulingNoDeps.pipe(Component.provide(
	Layer.mergeAll(ListPeople.layer, ListBookings.layer, UndoCalendarChange.layer).pipe(Layer.provideMerge(SchedulingLive)),
))

/** The whole app on its own in-memory Router, starting at `route` (the calendar by default), from the `fixture` sample. */
export const SchedulingTemplate = SchedulingApp.pipe(Component.provide((props: { readonly route?: SchedulingRoute | undefined; readonly fixture?: "sample" | "worst" | "empty" | undefined }) =>
	props.fixture === undefined
		? inMemory({ routes: SchedulingRoute, url: SchedulingRoute.print(props.route ?? SchedulingRoute.Calendar()) })
		: Layer.mergeAll(inMemory({ routes: SchedulingRoute, url: SchedulingRoute.print(props.route ?? SchedulingRoute.Calendar()) }), Layer.succeed(SchedulingFixture, props.fixture))))
