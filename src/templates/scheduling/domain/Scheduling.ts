import { Query } from "effect/ui"
import { Schema } from "effect"
import { Availability } from "../../../schedule/Availability.ts"
import { BookingDetails, BookingType } from "../../../schedule/BookingType.ts"
import { EventColor, ScheduleEvent } from "../../../schedule/Events.ts"

// A team's calendars and its public booking pages. People have calendars of events and weekly
// hours; each event type is a page people book a host on; a booking is an event on the host's
// calendar with who booked it, and can be moved or cancelled from its own links.

export const Person = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	name: Schema.String,
	email: Schema.String,
	title: Schema.String,
	timeZone: Schema.String,
	color: EventColor,
})
export type Person = typeof Person.Type

export const EventTypeRecord = /* @__PURE__ */ Schema.Struct({
	...BookingType.fields,
	/** the last part of its public link: /book/esther/intro */
	slug: Schema.String,
	host: Schema.String,
	color: EventColor,
	/** off: the link says it isn't taking bookings */
	active: Schema.Boolean,
})
export type EventTypeRecord = typeof EventTypeRecord.Type

export const BookingStatus = /* @__PURE__ */ Schema.Literals(["confirmed", "cancelled"])

export const Booking = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	type: Schema.String,
	host: Schema.String,
	start: Schema.String,
	end: Schema.String,
	/** the zone the visitor booked in */
	timeZone: Schema.String,
	details: BookingDetails,
	status: BookingStatus,
	/** the event it put on the host's calendar */
	event: Schema.String,
	/** goes up each time it moves, for the calendar file */
	sequence: Schema.Int,
	reason: Schema.optional(Schema.String),
})
export type Booking = typeof Booking.Type

export const NewBooking = /* @__PURE__ */ Schema.Struct({
	type: Schema.String,
	start: Schema.String,
	end: Schema.String,
	timeZone: Schema.String,
	details: BookingDetails,
})
export type NewBooking = typeof NewBooking.Type

export class SchedulingRefused extends Schema.TaggedError<SchedulingRefused>()("SchedulingRefused", { reason: Schema.String }) {}
export class SchedulingNotFound extends Schema.TaggedError<SchedulingNotFound>()("SchedulingNotFound", { kind: Schema.String, id: Schema.String }) {}

export const AvailabilityByPerson = /* @__PURE__ */ Schema.Record(Schema.String, Availability)

/** Every query reads through these; every write invalidates them. */
export const CalendarTag = Query.Tag("scheduling/calendar")
export const BookingTag = Query.Tag("scheduling/booking")

/** Who's signed in, in the sample. */
export const me = "esther"

/** Her zone. The calendar reads in it on any machine, so a 9:30 stand-up never shows as 6:30;
 * the public booking page still shows the visitor's own. */
export const timeZone = "America/New_York"

export { ScheduleEvent }
