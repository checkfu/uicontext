import { UiSchema } from "effect/ui"
import { Schema } from "effect"
import { formatTimeOfDay, IsoTime, timeSlots, uses12Hour } from "./dates/DateMath.ts"

// What a time picker is, on any host: its props, the change it asks for, and the times it offers.
// The browser's view is TimePicker.ts, the phone's native/TimePicker.ts.

export const TimePickerProps = /* @__PURE__ */ Schema.Struct({
	/** the time, HH:mm on a 24-hour clock, or null for none */
	value: Schema.NullOr(IsoTime),
	/** the reader's locale, for the clock and how times read */
	locale: Schema.optional(Schema.String),
	/** a 12-hour clock with AM and PM; the locale's clock when left out */
	hour12: Schema.optional(Schema.Boolean),
	/** minutes between the times listed; 30 by default */
	step: Schema.optional(Schema.Int),
	/** the first time allowed */
	min: Schema.optional(IsoTime),
	/** the last time allowed */
	max: Schema.optional(IsoTime),
	label: Schema.String,
	hideLabel: Schema.optional(Schema.Boolean),
	description: Schema.optional(Schema.String),
	/** the app's message about the value; it wins over the picker's own */
	error: Schema.optional(Schema.NullOr(Schema.String)),
	placeholder: Schema.optional(Schema.String),
	id: Schema.optional(Schema.String),
	name: Schema.optional(Schema.String),
	required: Schema.optional(Schema.Boolean),
	disabled: Schema.optional(Schema.Boolean),
	readOnly: Schema.optional(Schema.Boolean),
})
export type TimePickerProps = typeof TimePickerProps.Type

export const TimePickerEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** a time was picked or typed, or cleared (null): store it and pass it back as `value` */
	RequestedChange: { value: Schema.NullOr(IsoTime) },
})

export const hour12Of = (props: TimePickerProps) => props.hour12 ?? uses12Hour(props.locale)
export const timeLabel = (props: TimePickerProps, time: IsoTime) => formatTimeOfDay(time, props.locale, hour12Of(props))

export const problemOf = (props: TimePickerProps, time: IsoTime): string | null => {
	const say = (t: IsoTime) => timeLabel(props, t)
	if (props.min !== undefined && props.max !== undefined && props.min <= props.max && (time < props.min || time > props.max)) return `Pick a time from ${say(props.min)} to ${say(props.max)}.`
	if (props.min !== undefined && time < props.min) return `Pick a time at or after ${say(props.min)}.`
	if (props.max !== undefined && time > props.max) return `Pick a time at or before ${say(props.max)}.`
	return null
}

export const slotsOf = (props: TimePickerProps) =>
	timeSlots(props.step ?? 30).filter((t) => problemOf(props, t) === null).map((t) => ({ value: t, label: timeLabel(props, t) }))
