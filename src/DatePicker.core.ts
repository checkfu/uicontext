import { UiSchema } from "effect/ui"
import { Schema } from "effect"
import { boundsOf, clampDate, IsoDate, parseDate, startOfMonth, UnavailableDates } from "./dates/DateMath.ts"
import { DatePeriod, parsePeriod } from "./dates/Periods.ts"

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
	/** what the value stands for: the day, or the last day of its month, quarter, half or year */
	period: Schema.optional(DatePeriod),
	/**
	 * The spans a person can pick, such as ["day", "month", "quarter", "half", "year"]. With more
	 * than one, a switch shows them, and the box takes "Q4" and "May 2027". The field then shows the
	 * value as a button: "Q4 2026".
	 */
	periods: Schema.optional(Schema.Array(DatePeriod)),
	/** months shown side by side, 1 by default; a phone shows one */
	months: Schema.optional(Schema.Literals([1, 2])),
	/** shade Saturdays and Sundays, for picking around a working week */
	weekends: Schema.optional(Schema.Boolean),
	/** quick picks above the calendar: a label and the words it stands for, such as "end of week" */
	presets: Schema.optional(Schema.Array(Schema.Struct({ label: Schema.String, words: Schema.String }))),
	/**
	 * The id of the control that opened it, such as a list's cell or a property's button: the picker
	 * draws no field of its own and opens at once beside that control (on a phone, as a sheet). A pick
	 * or a dismissal emits `RequestedClose`, and the caller stops drawing it.
	 */
	openedFrom: Schema.optional(Schema.String),
	/**
	 * "field" (the default) types the day in a field; "trigger" draws no field: the caller's own
	 * button, in the `trigger` slot, opens the calendar, so a chip or a property row keeps its look
	 */
	look: Schema.optional(Schema.Literals(["field", "trigger"])),
})
export type DatePickerProps = typeof DatePickerProps.Type

export const DatePickerEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** a day was picked, typed or cleared (null): store it and pass it back as `value` */
	RequestedChange: { value: Schema.NullOr(IsoDate), period: Schema.optional(DatePeriod) },
	/** with `openedFrom`: the calendar shut, after a pick or a dismissal */
	RequestedClose: {},
})

export const rulesOf = (props: DatePickerProps) => ({ min: props.min, max: props.max, unavailable: props.unavailable })

/** The month to open on: the value's, else today's, kept inside min and max. */
export const openingMonth = (props: DatePickerProps) => {
	const { min, max } = boundsOf(rulesOf(props))
	return startOfMonth(clampDate(props.value ?? props.today, min, max))
}

/** What a person typed, as a span the picker takes ("Q4", "May 2027") or a day, or null. */
export const typedValue = (text: string, props: DatePickerProps): { readonly value: IsoDate; readonly period: DatePeriod } | null => {
	if ((props.periods ?? []).length > 0) {
		const span = parsePeriod(text, { today: props.today, locale: props.locale })
		if (span !== null && props.periods!.includes(span.period)) return span
	}
	const day = parseDate(text, { locale: props.locale, today: props.today, firstDay: props.firstDayOfWeek })
	return day === null ? null : { value: day, period: "day" }
}

/** A value a day picker can show: none, or a plain day (a date-time stays with its text box). */
export const isPlainDay = (value: unknown): value is IsoDate | null => value === null || (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/u.test(value))
