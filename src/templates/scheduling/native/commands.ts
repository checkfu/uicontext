import { Command } from "effect/ui"
import { Schema } from "effect"
import { Booking, BookingTag, CalendarTag, NewBooking, SchedulingNotFound, SchedulingRefused } from "../domain/Scheduling.ts"
import { Scheduling } from "../services/Scheduling.ts"

// The writes the phone's screens make, over the same `Scheduling` service as the browser's. Each
// answers with the service's own result; a screen maps it to its message with `Command.match`.

const refusal = Schema.Union([SchedulingRefused, SchedulingNotFound])

/** Books a time on an event type's page; a time someone took meanwhile is refused. */
export class BookTime extends Command.Service<BookTime>()("scheduling/native/BookTime", {
	args: { booking: NewBooking },
	success: Booking,
	error: refusal,
	invalidates: () => [BookingTag, CalendarTag],
}) {
	static readonly layer = this.toLayer(Scheduling.useSync((s) => ({ booking }) => s.book(booking)))
}

export class RescheduleBooking extends Command.Service<RescheduleBooking>()("scheduling/native/RescheduleBooking", {
	args: { id: Schema.String, start: Schema.String, end: Schema.String, reason: Schema.String },
	success: Booking,
	error: refusal,
	invalidates: () => [BookingTag, CalendarTag],
}) {
	static readonly layer = this.toLayer(Scheduling.useSync((s) => ({ id, start, end, reason }) => s.reschedule(id, start, end, reason)))
}

export class CancelBooking extends Command.Service<CancelBooking>()("scheduling/native/CancelBooking", {
	args: { id: Schema.String, reason: Schema.String },
	success: Booking,
	error: refusal,
	invalidates: () => [BookingTag, CalendarTag],
}) {
	static readonly layer = this.toLayer(Scheduling.useSync((s) => ({ id, reason }) => s.cancel(id, reason)))
}

/** The sentence a refusal shows. */
export const reasonOf = (e: SchedulingRefused | SchedulingNotFound) => (e._tag === "SchedulingRefused" ? e.reason : "This booking is gone.")
