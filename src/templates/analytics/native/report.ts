import { Component, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { DateRange } from "../../../dates/DateMath.ts"
import { Dimension, Segment } from "../domain/Analytics.ts"

// What every report on the phone is narrowed to, shared from above the app's shell: the period,
// whether to compare it with the one before, the segment, the time and the window's width. A screen reads it
// with `reads: { report: reportSource }` and narrows it with `$.send(ReportKey, ...)`.

export const ReportValue = Schema.Struct({
	range: DateRange,
	compare: Schema.Boolean,
	segment: Segment,
	now: Schema.String,
	width: Schema.Number,
	/** the period's length in days, to today */
	days: Schema.Number,
	/** one day picked on a chart, in place of the period */
	day: Schema.NullOr(Schema.String),
})
export type ReportValue = typeof ReportValue.Type

/** What a screen asks the shell to narrow to. */
export const narrowing = {
	/** the last this many days, written as a number */
	PickedPeriod: { days: Schema.String },
	/** one day, from a chart */
	DrilledToDay: { date: Schema.String },
	/** one value of a dimension, from a list */
	DrilledToValue: { dimension: Dimension, value: Schema.String },
	RemovedFilter: { dimension: Dimension },
} as const

export const ReportMessage = UiSchema.TaggedEnum(narrowing)

export const ReportKey = Component.sharedKey({
	name: "AnalyticsReports",
	schema: ReportValue,
	message: ReportMessage,
	receives: ["PickedPeriod", "DrilledToDay", "DrilledToValue", "RemovedFilter"],
})

export const reportSource = { owner: ReportKey } as const
