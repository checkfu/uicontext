import { Schema } from "effect"

// What a booking page books, with no host: the host, the kind of meeting and who booked it. Each
// host draws the page its own way.

export const BookingHost = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	name: Schema.String,
	/** "Onboarding lead at Northwind" */
	title: Schema.optional(Schema.String),
	image: Schema.optional(Schema.String),
	email: Schema.optional(Schema.String),
})
export type BookingHost = typeof BookingHost.Type

export const BookingType = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	title: Schema.String,
	description: Schema.optional(Schema.String),
	/** the lengths a visitor can pick, in minutes; the first is the default */
	durations: Schema.Array(Schema.Int),
	/** where it happens: "Video call", "Phone call", an address */
	location: Schema.String,
	/** minutes between offered starts; the length, up to an hour, by default */
	step: Schema.optional(Schema.Int),
})
export type BookingType = typeof BookingType.Type

export const BookingDetails = /* @__PURE__ */ Schema.Struct({
	name: Schema.String,
	email: Schema.String,
	notes: Schema.String,
	guests: Schema.Array(Schema.String),
})
export type BookingDetails = typeof BookingDetails.Type
