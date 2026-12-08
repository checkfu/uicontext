import { Command } from "effect/ui"
import { Schema } from "effect"
import { Availability } from "../../schedule/Availability.ts"
import { Booking, BookingTag, CalendarTag, EventTypeRecord, me, NewBooking, SchedulingNotFound, SchedulingRefused } from "./domain/Scheduling.ts"
import { ScheduleEvent, SeriesScope } from "../../schedule/Events.ts"
import { Scheduling } from "./services/Scheduling.ts"

// The writes both hosts make, over the template's service. Each answers with the service's own
// result; a page or a screen maps it to its message with `Command.match` or `Command.map`.

const refusal = Schema.Union([SchedulingRefused, SchedulingNotFound])

/** Books a time on an event type's page; a time someone took meanwhile is refused. */
export class BookTime extends Command.Service<BookTime>()("scheduling/BookTime", {
	args: { booking: NewBooking },
	success: Booking,
	error: refusal,
	invalidates: () => [BookingTag, CalendarTag],
}) {
	static readonly layer = this.toLayer(Scheduling.useSync((s) => ({ booking }) => s.book(booking)))
}

export class RescheduleBooking extends Command.Service<RescheduleBooking>()("scheduling/RescheduleBooking", {
	args: { id: Schema.String, start: Schema.String, end: Schema.String, reason: Schema.String },
	success: Booking,
	error: refusal,
	invalidates: () => [BookingTag, CalendarTag],
}) {
	static readonly layer = this.toLayer(Scheduling.useSync((s) => ({ id, start, end, reason }) => s.reschedule(id, start, end, reason)))
}

export class CancelBooking extends Command.Service<CancelBooking>()("scheduling/CancelBooking", {
	args: { id: Schema.String, reason: Schema.String },
	success: Booking,
	error: refusal,
	invalidates: () => [BookingTag, CalendarTag],
}) {
	static readonly layer = this.toLayer(Scheduling.useSync((s) => ({ id, reason }) => s.cancel(id, reason)))
}

/** Moves an event, or the times of a repeating one `scope` names, to new times; answers with the Undo key. */
export class MoveEvent extends Command.Service<MoveEvent>()("scheduling/MoveEvent", {
	args: { occurrence: Schema.String, start: Schema.String, end: Schema.String, scope: SeriesScope },
	success: Schema.String,
	error: refusal,
	mode: "queue",
	invalidates: () => [CalendarTag],
}) {
	static readonly layer = this.toLayer(Scheduling.useSync((s) => ({ occurrence, start, end, scope }) => s.moveOccurrence(occurrence, start, end, scope)))
}

/** Puts a new meeting on everyone's calendar. */
export class ScheduleMeeting extends Command.Service<ScheduleMeeting>()("scheduling/ScheduleMeeting", {
	args: { event: ScheduleEvent },
	success: ScheduleEvent,
	error: SchedulingRefused,
	invalidates: () => [CalendarTag],
}) {
	static readonly layer = this.toLayer(Scheduling.useSync((s) => ({ event }) => s.saveEvent(event)))
}

/** Saves one time of an event, or the times of a repeating one `scope` names; answers with the Undo key. */
export class SaveOccurrence extends Command.Service<SaveOccurrence>()("scheduling/SaveOccurrence", {
	args: { occurrence: Schema.String, event: ScheduleEvent, scope: SeriesScope },
	success: Schema.String,
	error: refusal,
	invalidates: () => [CalendarTag],
}) {
	static readonly layer = this.toLayer(Scheduling.useSync((s) => ({ occurrence, event, scope }) => s.saveOccurrence(occurrence, event, scope)))
}

/** Deletes one time of an event, or the times of a repeating one `scope` names; answers with the Undo key. */
export class RemoveOccurrence extends Command.Service<RemoveOccurrence>()("scheduling/RemoveOccurrence", {
	args: { occurrence: Schema.String, scope: SeriesScope },
	success: Schema.String,
	error: refusal,
	invalidates: () => [CalendarTag],
}) {
	static readonly layer = this.toLayer(Scheduling.useSync((s) => ({ occurrence, scope }) => s.removeOccurrence(occurrence, scope)))
}

/** Saves your weekly hours, and the days off and extra hours on top of them. */
export class SaveAvailability extends Command.Service<SaveAvailability>()("scheduling/SaveAvailability", {
	args: { value: Availability },
	success: Availability,
	error: SchedulingRefused,
	mode: "switch",
	invalidates: () => [BookingTag],
}) {
	static readonly layer = this.toLayer(Scheduling.useSync((s) => ({ value }) => s.setAvailability(me, value)))
}

/** Saves a booking page: a new one (no id yet), its settings, or whether it takes bookings. */
export class SaveEventType extends Command.Service<SaveEventType>()("scheduling/SaveEventType", {
	args: { type: EventTypeRecord },
	success: EventTypeRecord,
	error: SchedulingRefused,
	invalidates: () => [BookingTag],
}) {
	static readonly layer = this.toLayer(Scheduling.useSync((s) => ({ type }) => s.saveType(type)))
}
