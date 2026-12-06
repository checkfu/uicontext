import { Command, Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import * as Agent from "../../../../agent/Agent.ts"
import { accepted, Outcome, pending, refused } from "../../../../domain/Outcome.ts"
import { QueryView } from "../../../../QueryView.ts"
import { EmptyState } from "../../../../States.ts"
import { BookingDetails, BookingPage } from "../../../../schedule/Booking.ts"
import { expandEvents, millis } from "../../../../schedule/Events.ts"
import { sx } from "../../../../Sx.ts"
import { color, font, space } from "../../../../tokens.stylex.ts"
import { BookingTag, CalendarTag, type EventTypeRecord, type Person, type ScheduleEvent } from "../../domain/Scheduling.ts"
import { ListAvailability } from "../../queries/ListAvailability.ts"
import { ListEvents } from "../../queries/ListEvents.ts"
import { ListEventTypes } from "../../queries/ListEventTypes.ts"
import { ListPeople } from "../../queries/ListPeople.ts"
import { ReloadScheduling } from "../../queries/ReloadScheduling.ts"
import { cancelHref, rescheduleHref } from "../../routes.ts"
import { Scheduling, SchedulingLive } from "../../services/Scheduling.ts"
import { localeOf, localeSource } from "../../../../Locale.ts"

// `/book/:host/:type`: the public page a visitor opens from a link. It reads the host's hours and
// calendar, offers the open times, and books one; a time someone took in the meantime is refused
// with a reason, and the visitor picks again.

export const BookPageMessage = UiSchema.TaggedEnum({
	RequestedBooking: { request: Schema.String, start: Schema.String, end: Schema.String, duration: Schema.Int, timeZone: Schema.String, details: BookingDetails },
	SucceededBook: { request: Schema.String, id: Schema.String },
	FailedBook: { request: Schema.String, reason: Schema.String },
	ClickedRetry: {},
})

export class BookTime extends Command.Service<BookTime>()("scheduling/BookTime", {
	args: { request: Schema.String, type: Schema.String, start: Schema.String, end: Schema.String, timeZone: Schema.String, details: BookingDetails },
	success: BookPageMessage,
	invalidates: () => [BookingTag, CalendarTag],
}) {
	static readonly layer = this.toLayer(Scheduling.useSync((s) => ({ request, ...booking }) =>
		s.book(booking).pipe(Effect.match({
			onSuccess: (saved) => BookPageMessage.SucceededBook({ request, id: saved.id }),
			onFailure: (error) => BookPageMessage.FailedBook({ request, reason: error._tag === "SchedulingRefused" ? error.reason : "This page is gone." }),
		}))))
}

const BookPageAgent = Agent.contract({
	component: "BookPage",
	message: BookPageMessage,
	id: () => "scheduling-book",
	label: () => "Booking page",
	snapshot: { schema: Schema.Struct({ booked: Schema.NullOr(Schema.String) }), from: (model: { readonly booked: string | null }) => ({ booked: model.booked }) },
	actions: {
		RequestedBooking: { description: "Book a time: two ISO instants from the open times, the length in minutes, the visitor's zone, and their name, email, notes and guests", consequential: true },
	},
})

export const publicStyles = stylex.create({
	page: { display: "grid", alignContent: "start", justifyItems: "center", minBlockSize: "100%", paddingBlock: { default: 48, "@media (max-width: 640px)": space.lg }, paddingInline: space.lg, overflowY: "auto", overscrollBehavior: "contain", backgroundColor: color.app, boxSizing: "border-box" },
	inner: { inlineSize: "min(100%, 960px)" },
	foot: { marginBlockStart: space.xl, fontSize: font.xs, color: color.faint, textAlign: "center" },
})

/** The host and the event type a link names, or why there's nothing to book. */
export const typeOf = (types: ReadonlyArray<EventTypeRecord>, people: ReadonlyArray<Person>, host: string, slug: string) => {
	const type = types.find((t) => t.host === host && t.slug === slug)
	const person = people.find((p) => p.id === host)
	return type === undefined || person === undefined ? null : { type, person }
}

/** The host's busy time for the next few months: what a slot must stay clear of. */
export const busyOf = (events: ReadonlyArray<ScheduleEvent>, host: string, now: string) =>
	expandEvents(events.filter((e) => e.calendar === host && e.free !== true), now, new Date(millis(now) + 120 * 86_400_000).toISOString())
		.filter((o) => o.allDay !== true)
		.map((o) => ({ start: o.start, end: o.end }))

export const BookPageNoDeps = Html.component({
	name: "BookPage",
	props: Schema.Struct({ host: Schema.String, type: Schema.String, now: Schema.String }),
	model: Schema.Struct({ outcome: Schema.NullOr(Outcome), booked: Schema.NullOr(Schema.String) }),
	message: BookPageMessage,
	reads: { locale: localeSource },
	queries: {
		types: { query: ListEventTypes, args: () => ({}) },
		people: { query: ListPeople, args: () => ({}) },
		availability: { query: ListAvailability, args: () => ({}) },
		events: { query: ListEvents, args: () => ({}) },
	},
	restore: (model) => ({ ...model, outcome: model.outcome?._tag === "Pending" ? null : model.outcome }),
}).make({
	init: () => ({ outcome: null, booked: null }),
	subscriptions: ($) => [BookPageAgent($)],
	update: {
		RequestedBooking: ($, { request, start, end, timeZone, details }) =>
			$.evolve({ outcome: pending(request) }).run(BookTime.make({ request, type: $.props.type, start, end, timeZone, details }).pipe(Command.afterRefetch("3 seconds"))),
		SucceededBook: ($, { request, id }) => $.evolve({ outcome: accepted(request), booked: id }),
		FailedBook: ($, { request, reason }) => $.evolve({ outcome: refused(request, reason) }),
		ClickedRetry: ($) => $.run(ReloadScheduling.make()),
	},
	view: (h, model) => {
		const types = AsyncResult.getOrElse(h.queries.types, () => [])
		const people = AsyncResult.getOrElse(h.queries.people, () => [])
		const availability = AsyncResult.getOrElse(h.queries.availability, () => ({}) as Readonly<Record<string, never>>)
		const events = AsyncResult.getOrElse(h.queries.events, () => [])
		const loaded = AsyncResult.all({ types: h.queries.types, people: h.queries.people, availability: h.queries.availability, events: h.queries.events })
		const found = typeOf(types, people, h.props.host, h.props.type)
		const hours = found === null ? undefined : availability[found.person.id]
		const content = QueryView(h, loaded, {
			label: "Loading the booking page",
			fill: true,
			loading: () => h.p.attrs({ role: "status" }).children("Loading…"),
			copy: { Unreachable: "Couldn’t load this booking page." },
			retry: BookPageMessage.ClickedRetry(),
			ready: () => found === null || hours === undefined
				? EmptyState(h, { heading: "h2", title: "This booking link doesn't work", hint: "Check the link with the person who sent it." })
				: !found.type.active && model.booked === null
					? EmptyState(h, { heading: "h2", title: `${found.type.title} isn't taking bookings`, hint: `${found.person.name.split(" ")[0]} has paused this page. Ask them for another time.` })
					: BookingPage(h, {
						key: `${found.type.id}`,
						props: {
							host: { id: found.person.id, name: found.person.name, title: found.person.title, email: found.person.email },
							eventType: found.type,
							availability: hours,
							busy: busyOf(events, found.person.id, h.props.now),
							now: h.props.now,
							outcome: model.outcome,
							...(model.booked === null ? {} : { manage: { reschedule: rescheduleHref(model.booked), cancel: cancelHref(model.booked) } }),
							locale: localeOf(h, undefined) ?? "en-US",
						},
						onEmit: { RequestedBooking: (booking) => BookPageMessage.RequestedBooking(booking) },
					}),
		})
		return h.main.attrs(sx(publicStyles.page)).children(h.div.attrs(sx(publicStyles.inner)).children(content, h.p.attrs(sx(publicStyles.foot)).children("Times are shown in your time zone.")))
	},
})

export const BookPage = BookPageNoDeps.pipe(Component.provide(
	Layer.mergeAll(ListEventTypes.layer, ListPeople.layer, ListAvailability.layer, ListEvents.layer, BookTime.layer).pipe(Layer.provide(SchedulingLive)),
))
