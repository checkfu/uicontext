import { UiSchema } from "effect/ui"
import { Schema } from "effect"
import { boundsOf, clampDate, IsoDate, startOfMonth, UnavailableDates } from "./dates/DateMath.ts"

// What a date picker is, on any host: its props, the change it asks for, and the rules a day meets.
// The browser's view is DatePicker.ts, the phone's native/DatePicker.ts.

export const DatePickerProps = /* @__PURE__ */ Schema.Struct({
	/** the day, as YYYY-MM-DD, or null for none */
	value: Schema.NullOr(IsoDate),
	/** today in the reader's time zone, from the app: the calendar marks it and starts there */
	today: IsoDate,
	/** the reader's locale, for the field's order, month names and the week's first day */
	locale: Schema.optional(Schema.String),
	/** the visible label, which names the field and the calendar */
	label: Schema.String,
	/** keep the label for screen readers only */
	hideLabel: Schema.optional(Schema.Boolean),
	/** a hint under the field */
	description: Schema.optional(Schema.String),
	/** the app's message about the value; it wins over the field's own */
	error: Schema.optional(Schema.NullOr(Schema.String)),
	/** the first day allowed */
	min: Schema.optional(IsoDate),
	/** the last day allowed */
	max: Schema.optional(IsoDate),
	/** days that can't be picked: listed days and weekdays */
	unavailable: Schema.optional(UnavailableDates),
	/** the weekday weeks start on, 0 for Sunday; the locale's when left out */
	firstDayOfWeek: Schema.optional(Schema.Int),
	/** the field's id, unique on the page */
	id: Schema.optional(Schema.String),
	/** submits the value under this name in a form */
	name: Schema.optional(Schema.String),
	required: Schema.optional(Schema.Boolean),
	disabled: Schema.optional(Schema.Boolean),
	readOnly: Schema.optional(Schema.Boolean),
	/** show a clear button while there's a value; on by default */
	clearable: Schema.optional(Schema.Boolean),
	/** show the box that takes typed words such as "next fri"; on by default */
	typing: Schema.optional(Schema.Boolean),
})
export type DatePickerProps = typeof DatePickerProps.Type

export const DatePickerEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** a day was picked, typed or cleared (null): store it and pass it back as `value` */
	RequestedChange: { value: Schema.NullOr(IsoDate) },
})

export const rulesOf = (props: DatePickerProps) => ({ min: props.min, max: props.max, unavailable: props.unavailable })

/** The month to open on: the value's, else today's, kept inside min and max. */
export const openingMonth = (props: DatePickerProps) => {
	const { min, max } = boundsOf(rulesOf(props))
	return startOfMonth(clampDate(props.value ?? props.today, min, max))
}
