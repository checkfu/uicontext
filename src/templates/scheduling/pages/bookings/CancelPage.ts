import { Command, Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Effect, Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { accepted, Outcome, pending, refused } from "../../../../domain/Outcome.ts"
import { QueryView } from "../../../../QueryView.ts"
import { EmptyState } from "../../../../States.ts"
import { BookingCancel } from "../../../../schedule/Booking.ts"
import { millis } from "../../../../schedule/Events.ts"
import { sx } from "../../../../Sx.ts"
import { BookingTag, CalendarTag } from "../../domain/Scheduling.ts"
import { ListBookings } from "../../queries/ListBookings.ts"
import { ListEventTypes } from "../../queries/ListEventTypes.ts"
import { ListPeople } from "../../queries/ListPeople.ts"
import { ReloadScheduling } from "../../queries/ReloadScheduling.ts"
import { bookHref } from "../../routes.ts"
import { Scheduling, SchedulingLive } from "../../services/Scheduling.ts"
import { publicStyles } from "../book/BookPage.ts"
import { localeOf, localeSource } from "../../../../Locale.ts"

// `/bookings/:id/cancel`: the cancel link in a confirmation. The booking, a reason the host sees,
// and the button; a booking already cancelled or already over says so instead.

export const CancelPageMessage = UiSchema.TaggedEnum({
	RequestedCancel: { request: Schema.String, reason: Schema.String },
	SucceededCancel: { request: Schema.String },
	FailedCancel: { request: Schema.String, reason: Schema.String },
	ClickedRetry: {},
})

export class CancelBooking extends Command.Service<CancelBooking>()("scheduling/CancelBooking", {
	args: { request: Schema.String, id: Schema.String, reason: Schema.String },
	success: CancelPageMessage,
	invalidates: () => [BookingTag, CalendarTag],
}) {
	static readonly layer = this.toLayer(Scheduling.useSync((s) => ({ request, id, reason }) =>
		s.cancel(id, reason).pipe(Effect.match({
			onSuccess: () => CancelPageMessage.SucceededCancel({ request }),
			onFailure: (error) => CancelPageMessage.FailedCancel({ request, reason: error._tag === "SchedulingRefused" ? error.reason : "This booking no longer exists." }),
		}))))
}

export const CancelPageNoDeps = Html.component({
	name: "CancelPage",
	props: Schema.Struct({ id: Schema.String, now: Schema.String }),
	model: Schema.Struct({ outcome: Schema.NullOr(Outcome) }),
	message: CancelPageMessage,
	reads: { locale: localeSource },
	queries: {
		bookings: { query: ListBookings, args: () => ({}) },
		types: { query: ListEventTypes, args: () => ({}) },
		people: { query: ListPeople, args: () => ({}) },
	},
	restore: (model) => ({ outcome: model.outcome?._tag === "Pending" ? null : model.outcome }),
}).make({
	init: () => ({ outcome: null }),
	update: {
		RequestedCancel: ($, { request, reason }) => $.evolve({ outcome: pending(request) }).run(CancelBooking.make({ request, id: $.props.id, reason }).pipe(Command.afterRefetch("3 seconds"))),
		SucceededCancel: ($, { request }) => $.evolve({ outcome: accepted(request) }),
		FailedCancel: ($, { request, reason }) => $.evolve({ outcome: refused(request, reason) }),
		ClickedRetry: ($) => $.run(ReloadScheduling.make()),
	},
	view: (h, model) => {
		const loaded = AsyncResult.all({ bookings: h.queries.bookings, types: h.queries.types, people: h.queries.people })
		const booking = AsyncResult.getOrElse(h.queries.bookings, () => []).find((b) => b.id === h.props.id)
		const type = AsyncResult.getOrElse(h.queries.types, () => []).find((t) => t.id === booking?.type)
		const host = AsyncResult.getOrElse(h.queries.people, () => []).find((p) => p.id === booking?.host)
		const settled = model.outcome?._tag === "Accepted"
		const closed = booking === undefined || settled ? undefined
			: booking.status === "cancelled" ? "It's already cancelled."
				: millis(booking.end) < millis(h.props.now) ? "This meeting already happened." : undefined
		const content = QueryView(h, loaded, {
			label: "Loading the booking",
			fill: true,
			loading: () => h.p.attrs({ role: "status" }).children("Loading…"),
			copy: { Unreachable: "Couldn’t load this booking." },
			retry: CancelPageMessage.ClickedRetry(),
			ready: () => booking === undefined || type === undefined || host === undefined
				? EmptyState(h, { heading: "h2", title: "This link doesn't work", hint: "The booking may have been removed." })
				: BookingCancel(h, {
					key: `cancel-${booking.id}`,
					props: {
						host: { id: host.id, name: host.name, title: host.title },
						title: type.title,
						start: booking.start,
						end: booking.end,
						timeZone: booking.timeZone,
						outcome: model.outcome,
						bookAgain: bookHref(host.id, type.slug),
						...(closed === undefined ? {} : { closed }),
						locale: localeOf(h, undefined) ?? "en-US",
					},
					onEmit: { RequestedCancel: (c) => CancelPageMessage.RequestedCancel(c) },
				}),
		})
		return h.main.attrs(sx(publicStyles.page)).children(h.div.attrs(sx(publicStyles.inner)).children(content))
	},
})

export const CancelPage = CancelPageNoDeps.pipe(Component.provide(
	Layer.mergeAll(ListBookings.layer, ListEventTypes.layer, ListPeople.layer, CancelBooking.layer).pipe(Layer.provide(SchedulingLive)),
))
