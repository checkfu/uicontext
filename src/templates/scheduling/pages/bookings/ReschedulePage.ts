import { Command, Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Effect, Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { accepted, Outcome, pending, refused } from "../../../../domain/Outcome.ts"
import { QueryView } from "../../../../QueryView.ts"
import { EmptyState } from "../../../../States.ts"
import { BookingDetails, BookingPage } from "../../../../schedule/Booking.ts"
import { millis } from "../../../../schedule/Events.ts"
import { sx } from "../../../../Sx.ts"
import { BookingTag, CalendarTag } from "../../domain/Scheduling.ts"
import { ListAvailability } from "../../queries/ListAvailability.ts"
import { ListBookings } from "../../queries/ListBookings.ts"
import { ListEvents } from "../../queries/ListEvents.ts"
import { ListEventTypes } from "../../queries/ListEventTypes.ts"
import { ListPeople } from "../../queries/ListPeople.ts"
import { ReloadScheduling } from "../../queries/ReloadScheduling.ts"
import { bookHref, cancelHref, rescheduleHref } from "../../routes.ts"
import { Scheduling, SchedulingLive } from "../../services/Scheduling.ts"
import { busyOf, publicStyles } from "../book/BookPage.ts"
import { localeOf, localeSource } from "../../../../Locale.ts"

// `/bookings/:id/reschedule`: the link in a confirmation. The same booking page, with the old time
// crossed out beside the new one and a reason in place of the form.

export const ReschedulePageMessage = UiSchema.TaggedEnum({
	RequestedBooking: { request: Schema.String, start: Schema.String, end: Schema.String, duration: Schema.Int, timeZone: Schema.String, details: BookingDetails },
	SucceededReschedule: { request: Schema.String },
	FailedReschedule: { request: Schema.String, reason: Schema.String },
	ClickedRetry: {},
})

export class RescheduleBooking extends Command.Service<RescheduleBooking>()("scheduling/RescheduleBooking", {
	args: { request: Schema.String, id: Schema.String, start: Schema.String, end: Schema.String, reason: Schema.String },
	success: ReschedulePageMessage,
	invalidates: () => [BookingTag, CalendarTag],
}) {
	static readonly layer = this.toLayer(Scheduling.useSync((s) => ({ request, id, start, end, reason }) =>
		s.reschedule(id, start, end, reason).pipe(Effect.match({
			onSuccess: () => ReschedulePageMessage.SucceededReschedule({ request }),
			onFailure: (error) => ReschedulePageMessage.FailedReschedule({ request, reason: error._tag === "SchedulingRefused" ? error.reason : "This booking no longer exists." }),
		}))))
}

export const ReschedulePageNoDeps = Html.component({
	name: "ReschedulePage",
	props: Schema.Struct({ id: Schema.String, now: Schema.String }),
	model: Schema.Struct({ outcome: Schema.NullOr(Outcome) }),
	message: ReschedulePageMessage,
	reads: { locale: localeSource },
	queries: {
		bookings: { query: ListBookings, args: () => ({}) },
		types: { query: ListEventTypes, args: () => ({}) },
		people: { query: ListPeople, args: () => ({}) },
		availability: { query: ListAvailability, args: () => ({}) },
		events: { query: ListEvents, args: () => ({}) },
	},
	restore: (model) => ({ outcome: model.outcome?._tag === "Pending" ? null : model.outcome }),
}).make({
	init: () => ({ outcome: null }),
	update: {
		RequestedBooking: ($, { request, start, end, details }) =>
			$.evolve({ outcome: pending(request) }).run(RescheduleBooking.make({ request, id: $.props.id, start, end, reason: details.notes.trim() }).pipe(Command.afterRefetch("3 seconds"))),
		SucceededReschedule: ($, { request }) => $.evolve({ outcome: accepted(request) }),
		FailedReschedule: ($, { request, reason }) => $.evolve({ outcome: refused(request, reason) }),
		ClickedRetry: ($) => $.run(ReloadScheduling.make()),
	},
	view: (h, model) => {
		const q = h.queries
		const loaded = AsyncResult.all({ bookings: q.bookings, types: q.types, people: q.people, availability: q.availability, events: q.events })
		const booking = AsyncResult.getOrElse(h.queries.bookings, () => []).find((b) => b.id === h.props.id)
		const type = AsyncResult.getOrElse(h.queries.types, () => []).find((t) => t.id === booking?.type)
		const host = AsyncResult.getOrElse(h.queries.people, () => []).find((p) => p.id === booking?.host)
		const hours = host === undefined ? undefined : AsyncResult.getOrElse(h.queries.availability, () => ({}) as Readonly<Record<string, never>>)[host.id]
		const settled = model.outcome?._tag === "Accepted"
		const content = QueryView(h, loaded, {
			label: "Loading the booking",
			fill: true,
			loading: () => h.p.attrs({ role: "status" }).children("Loading…"),
			copy: { Unreachable: "Couldn’t load this booking." },
			retry: ReschedulePageMessage.ClickedRetry(),
			ready: () => booking === undefined || type === undefined || host === undefined || hours === undefined
				? EmptyState(h, { heading: "h2", title: "This link doesn't work", hint: "The booking may have been removed." })
				: booking.status === "cancelled" && !settled
					? EmptyState(h, { heading: "h2", title: "This booking was cancelled", hint: "Book a new time instead.", actions: [h.a.attrs({ href: bookHref(host.id, type.slug) }).children("Book a time")] })
					: millis(booking.end) < millis(h.props.now) && !settled
						? EmptyState(h, { heading: "h2", title: "This meeting already happened", actions: [h.a.attrs({ href: bookHref(host.id, type.slug) }).children("Book another")] })
						: BookingPage(h, {
							key: `reschedule-${booking.id}`,
							props: {
								host: { id: host.id, name: host.name, title: host.title, email: host.email },
								eventType: { ...type, durations: [Math.round((millis(booking.end) - millis(booking.start)) / 60_000)] },
								availability: hours,
								busy: busyOf(AsyncResult.getOrElse(h.queries.events, () => []), host.id, h.props.now),
								now: h.props.now,
								initialTimeZone: booking.timeZone,
								outcome: model.outcome,
								rescheduling: { start: booking.start, end: booking.end, name: booking.details.name, email: booking.details.email },
								manage: { reschedule: rescheduleHref(booking.id), cancel: cancelHref(booking.id) },
								locale: localeOf(h, undefined) ?? "en-US",
							},
							onEmit: { RequestedBooking: (b) => ReschedulePageMessage.RequestedBooking(b) },
						}),
		})
		return h.main.attrs(sx(publicStyles.page)).children(h.div.attrs(sx(publicStyles.inner)).children(content))
	},
})

export const ReschedulePage = ReschedulePageNoDeps.pipe(Component.provide(
	Layer.mergeAll(ListBookings.layer, ListEventTypes.layer, ListPeople.layer, ListAvailability.layer, ListEvents.layer, RescheduleBooking.layer).pipe(Layer.provide(SchedulingLive)),
))
