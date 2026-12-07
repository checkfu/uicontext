import { Component, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { Item, Property } from "./domain/Record.ts"
import { valueKind } from "./domain/RecordQuery.ts"
import {
	ChartAggregate,
	DateBucket,
	defaultChart,
	RecordChartConfig,
	RecordChartKind,
	RecordChartSort,
	settleChart,
} from "./domain/RecordChart.ts"
import { localeSource } from "./locale/key.ts"
import { themeSource } from "./theme/key.ts"

// What a chart of records is, on any host: its props, its settings and the rules for changing them.
// The app keeps the settings (on the view, as `View.chart`); every change asks for a new set. The
// browser's view is RecordChart.ts, the phone's native/RecordChart.ts.

export const RecordChartProps = /* @__PURE__ */ Schema.Struct({
	/** what the chart shows, for screen readers: "Tasks by status" */
	label: Schema.String,
	properties: Schema.Array(Property),
	/** the records the view lets through */
	items: Schema.Array(Item),
	/** the settings; a bar per choice of the first select, counting records, when left out */
	config: Schema.optional(RecordChartConfig),
	/** shows the settings button; true by default */
	editable: Schema.optional(Schema.Boolean),
	/** the records are on their way */
	loading: Schema.optional(Schema.Boolean),
	/** the plot's height; 240 by default */
	height: Schema.optional(Schema.Number),
	/** what an empty chart says: "No tasks in this view." */
	empty: Schema.optional(Schema.String),
})
export type RecordChartProps = typeof RecordChartProps.Type

export const RecordChartModel = /* @__PURE__ */ Schema.Struct({ settings: Schema.Boolean })
export type RecordChartModel = typeof RecordChartModel.Type

export const RecordChartMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	ToggledSettings: { open: Schema.Boolean },
	PickedKind: { kind: Schema.String },
	/** "" for none */
	PickedGroupBy: { key: Schema.String },
	PickedBucket: { bucket: Schema.String },
	PickedStackBy: { key: Schema.String },
	PickedAggregate: { aggregate: Schema.String },
	PickedField: { key: Schema.String },
	PickedSort: { sort: Schema.String },
	ToggledHideEmpty: { hide: Schema.Boolean },
})

export const RecordChartEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** the settings changed: keep them on the view */
	RequestedConfig: { config: RecordChartConfig },
})

/** The settings in force: the app's, made safe for these properties. */
export const configOf = (props: RecordChartProps) => settleChart(props.config ?? defaultChart(props.properties), props.properties)

/** Whether the chart's x axis is dates, so the settings offer a bucket. */
export const groupsDates = (props: RecordChartProps, config = configOf(props)) => {
	const by = props.properties.find((p) => p.key === config.groupBy)
	return by !== undefined && valueKind(by) === "date"
}

const RecordChartDefinition = /* @__PURE__ */ Component.define({
	name: "RecordChart",
	props: RecordChartProps,
	model: RecordChartModel,
	message: RecordChartMessage,
	events: RecordChartEvents,
	reads: { locale: localeSource, theme: themeSource },
})

const isKind = Schema.is(RecordChartKind)
const isBucket = Schema.is(DateBucket)
const isAggregate = Schema.is(ChartAggregate)
const isSort = Schema.is(RecordChartSort)

export const RecordChartLogic = /* @__PURE__ */ RecordChartDefinition.logic({
	init: () => ({ settings: false }),
	update: ($, message) => {
		const config = configOf($.props)
		const change = (next: RecordChartConfig) => {
			const settled = settleChart(next, $.props.properties)
			return $.props.editable === false || JSON.stringify(settled) === JSON.stringify(config) ? $.model : $.emit(RecordChartEvents.RequestedConfig({ config: settled }))
		}
		const has = (key: string) => key === "" || $.props.properties.some((p) => p.key === key)
		return RecordChartMessage.match(message, {
			ToggledSettings: ({ open }) => ($.props.editable === false ? $.model : $.evolve({ settings: open })),
			PickedKind: ({ kind }) => (isKind(kind) ? change({ ...config, kind }) : $.model),
			PickedGroupBy: ({ key }) => (has(key) ? change({ ...config, groupBy: key === "" ? null : key }) : $.model),
			PickedBucket: ({ bucket }) => (isBucket(bucket) ? change({ ...config, bucket }) : $.model),
			PickedStackBy: ({ key }) => (has(key) ? change({ ...config, stackBy: key === "" ? null : key }) : $.model),
			// a new aggregate keeps its property when it can read it; settling picks one when it can't
			PickedAggregate: ({ aggregate }) => (isAggregate(aggregate) ? change({ ...config, aggregate }) : $.model),
			PickedField: ({ key }) => (has(key) && key !== "" ? change({ ...config, field: key }) : $.model),
			PickedSort: ({ sort }) => (isSort(sort) ? change({ ...config, sort }) : $.model),
			ToggledHideEmpty: ({ hide }) => change({ ...config, hideEmpty: hide }),
		})
	},
})
