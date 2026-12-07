import { UiSchema } from "effect/ui"
import { Schema } from "effect"
import { boundsOf, clampDate, DateRange, formatRange, IsoDate, orderRange, previousPeriod, RangePresetId, rangePresets, UnavailableDates } from "./dates/DateMath.ts"

// A report's period, with no view: the browser draws it in src/DateRangePicker.ts and a phone in
// src/native/DateRangePicker.ts. Both take the same props and ask for the same change.

export const DateRangePickerProps = /* @__PURE__ */ Schema.Struct({
	/** the period, both days included, or null for none */
	value: Schema.NullOr(DateRange),
	/** today in the reader's time zone, from the app: presets end here */
	today: IsoDate,
	/** the reader's locale, for dates, month names and the week's first day */
	locale: Schema.optional(Schema.String),
	/** the visible label, which names the button and the popover */
	label: Schema.String,
	hideLabel: Schema.optional(Schema.Boolean),
	description: Schema.optional(Schema.String),
	/** the app's message about the range */
	error: Schema.optional(Schema.NullOr(Schema.String)),
	/** what the button says with no range */
	placeholder: Schema.optional(Schema.String),
	min: Schema.optional(IsoDate),
	max: Schema.optional(IsoDate),
	unavailable: Schema.optional(UnavailableDates),
	firstDayOfWeek: Schema.optional(Schema.Int),
	/** the presets offered, in order; all of them when left out, none with [] */
	presets: Schema.optional(Schema.Array(RangePresetId)),
	/** offer "Compare with the previous period" */
	offerCompare: Schema.optional(Schema.Boolean),
	/** the comparison is on */
	compare: Schema.optional(Schema.Boolean),
	id: Schema.optional(Schema.String),
	disabled: Schema.optional(Schema.Boolean),
})
export type DateRangePickerProps = typeof DateRangePickerProps.Type

export const DateRangePickerEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/**
	 * a range was applied: store `value`, and pass `compare !== null` back as `compare`; `preset` is
	 * the preset it came from, and `compare` the period to compare with
	 */
	RequestedChange: { value: DateRange, preset: Schema.NullOr(RangePresetId), compare: Schema.NullOr(DateRange) },
})

/** The presets offered, each clamped to `min` and `max`. */
export const presetsOf = (props: DateRangePickerProps) => {
	const all = rangePresets(props.today)
	const wanted = props.presets ?? all.map((p) => p.id)
	const { min, max } = boundsOf(props)
	return wanted.flatMap((id) => all.filter((p) => p.id === id))
		.map((p) => ({ ...p, range: { start: clampDate(p.range.start, min, max), end: clampDate(p.range.end, min, max) } }))
}

/** What the field says: the preset a range matches, or the range; and below it, the range and the comparison. */
export const summaryOf = (props: DateRangePickerProps) => {
	if (props.value === null) return null
	const range = (r: DateRange) => formatRange(r, props.locale, { month: "short", day: "numeric", year: "numeric" })
	const applied = presetsOf(props).find((x) => x.range.start === props.value!.start && x.range.end === props.value!.end)
	const secondary = [applied === undefined ? null : range(props.value), props.compare === true ? `vs ${range(previousPeriod(props.value))}` : null].filter((x) => x !== null).join(" · ")
	return { primary: applied?.label ?? range(props.value), secondary }
}

/**
 * The range after a tap on `day`: the first tap starts a new range of one day, the second ends it,
 * in either order. `anchor` is the first tap, waiting for the second.
 */
export const tapDay = (anchor: IsoDate | null, day: IsoDate): { readonly draft: DateRange; readonly anchor: IsoDate | null } =>
	anchor === null ? { draft: { start: day, end: day }, anchor: day } : { draft: orderRange(anchor, day), anchor: null }

// re-exported so a host needs one import for the period's types
export { DateRange, IsoDate, RangePresetId }
