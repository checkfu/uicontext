import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { localeRead } from "../../../../locale/labels.ts"
import { Button } from "../../../../native/Button.ts"
import { Callout } from "../../../../native/Callout.ts"
import { Chart } from "../../../../native/Chart.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { PieChart } from "../../../../native/PieChart.ts"
import { SegmentedControl } from "../../../../native/SegmentedControl.ts"
import { Skeleton } from "../../../../native/Skeleton.ts"
import { Sparkline } from "../../../../native/Sparkline.ts"
import { themeOf, themeSource } from "../../../../native/Theme.ts"
import { compact, dateTime, number, signedPercent } from "../../components/format.ts"
import { Dimension, dimensionLabel } from "../../domain/Analytics.ts"
import { GetEvent } from "../../queries/GetEvent.ts"
import { ListEvents } from "../../queries/ListEvents.ts"
import { ReloadReports } from "../../queries/ReloadReports.ts"
import { AnalyticsRoute } from "../../routes.ts"
import { Card, changeColor, chartWidth, Row, styles } from "../parts.ts"
import { ReportKey, ReportMessage, reportSource } from "../report.ts"

// Events on a phone: every event the product sends, its count, change and trend; an event opens
// with its count by day beside the period before, who sent it by country, device, source or plan,
// and the latest few. Press a slice's row to narrow every report to it.

const EventsMessage = UiSchema.TaggedEnum({
	PressedEvent: { name: Schema.String },
	PressedRetry: {},
})

const loadingView = <M>(h: Native.H<M>, label: string) => {
	const s = styles(themeOf(h))
	return h.view.style(s.screen).children(h.view.style(s.loading).prop("role", "progressbar").prop("accessibilityLabel", label).children(
		...[0, 1, 2, 3].map((i) => h.view.key(`s${i}`).children(Skeleton(h, { shape: "rect", height: 56 }))),
	))
}

export const EventsScreen = Native.component({
	name: "AnalyticsEvents",
	props: Schema.Struct({}),
	model: Schema.Struct({}),
	message: EventsMessage,
	reads: { theme: themeSource, report: reportSource },
	queries: { events: { query: ListEvents, args: ({ reads }) => ({ range: reads.report.range, segment: reads.report.segment }) } },
}).make({
	init: () => ({}),
	update: {
		PressedEvent: ($, { name }) => $.run(Router.push(AnalyticsRoute, AnalyticsRoute.Event({ params: { name } })).pipe(Command.asNoop)),
		PressedRetry: ($) => $.run(ReloadReports.make()),
	},
	view: (h) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const locale = localeRead(h)?.locale ?? "en-US"
		const result = h.queries.events
		if (AsyncResult.isFailure(result)) {
			return h.view.style(s.screen).children(h.view.style(s.content).children(
				Callout(h, { tone: "danger", title: "Couldn't load events." }, Button(h, { label: "Try again", onPress: EventsMessage.PressedRetry() })),
			))
		}
		if (!AsyncResult.isSuccess(result)) return loadingView(h, "Loading events")
		const events = result.value
		if (events.length === 0) return h.view.style(s.screen).children(EmptyState(h, { title: "No events in this period", hint: "Pick a longer period, or clear the segment." }))
		return h.view.style(s.screen).children(
			h.scroll.style(s.scroll).contentContainerStyle(s.content).children(
				Card(h, null, events.map((e, i) => {
					const change = h.reads.report.compare && e.previous > 0 ? (e.count - e.previous) / e.previous : null
					return Row(h, {
						key: e.name,
						first: i === 0,
						title: e.name,
						meta: `${compact(e.users, locale)} people${change === null ? "" : ` · ${signedPercent(change, locale)}`}`,
						value: compact(e.count, locale),
						lead: Sparkline(h, { label: `${e.name} a day`, values: e.trend, width: 48, height: 20 }),
						label: `${e.name}, ${number(e.count, locale)} times by ${number(e.users, locale)} people${change === null ? "" : `, ${signedPercent(change, locale)} vs the period before`}`,
						onPress: EventsMessage.PressedEvent({ name: e.name }),
						testID: `event-row-${e.name}`,
					})
				}), "list"),
			),
		)
	},
})

const EventMessage = UiSchema.TaggedEnum({
	ReadDay: { x: Schema.Union([Schema.String, Schema.Number]) },
	PickedDimension: { dimension: Schema.String },
	PressedSlice: { value: Schema.String },
	PressedRetry: {},
})

export const EventScreen = Native.component({
	name: "AnalyticsEvent",
	props: Schema.Struct({ name: Schema.String }),
	model: Schema.Struct({ day: Schema.NullOr(Schema.String), dimension: Dimension }),
	message: EventMessage,
	reads: { theme: themeSource, report: reportSource },
	queries: { event: { query: GetEvent, args: ({ props, reads }) => ({ name: props.name, range: reads.report.range, segment: reads.report.segment }) } },
}).make({
	init: () => ({ day: null, dimension: "country" }),
	update: {
		ReadDay: ($, { x }) => $.evolve({ day: String(x) }),
		PickedDimension: ($, { dimension }) => $.evolve({ dimension: Schema.is(Dimension)(dimension) ? dimension : "country" }),
		// the smallest values folded together aren't one value to narrow to
		PressedSlice: ($, { value }) => value === "other" ? $.model : $.send(ReportKey, ReportMessage.DrilledToValue({ dimension: $.model.dimension, value })),
		PressedRetry: ($) => $.run(ReloadReports.make()),
	},
	view: (h, model) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const locale = localeRead(h)?.locale ?? "en-US"
		const result = h.queries.event
		if (AsyncResult.isFailure(result)) {
			return h.view.style(s.screen).children(h.view.style(s.content).children(
				Callout(h, { tone: "danger", title: "Couldn't load this event." }, Button(h, { label: "Try again", onPress: EventMessage.PressedRetry() })),
			))
		}
		if (!AsyncResult.isSuccess(result)) return loadingView(h, "Loading the event")
		const { summary, days, breakdown, recent } = result.value
		const compare = h.reads.report.compare
		const change = compare && summary.previous > 0 ? (summary.count - summary.previous) / summary.previous : null
		const rows = breakdown.find((b) => b.dimension === model.dimension)?.rows ?? []
		return h.view.style(s.screen).children(
			h.scroll.style(s.scroll).contentContainerStyle(s.content).children(
				Card(h, null, [
					h.text.style(s.title).prop("role", "heading").children(summary.name),
					summary.description === "" ? null : h.text.style(s.hint).children(summary.description),
					h.text.style(s.statValue).children(`${number(summary.count, locale)} times`),
					h.text.style(s.rowMeta).children(`by ${number(summary.users, locale)} people`),
					change === null ? null : h.text.style({ ...s.change, color: changeColor(theme, change) }).children(`${signedPercent(change, locale)} vs the period before`),
				], "head"),
				Card(h, "By day", [Chart(h, {
					type: "line",
					label: `${summary.name} by day`,
					series: [
						{ id: "count", label: "This period", points: days.map((d) => ({ x: d.date, y: d.count })) },
						...(compare ? [{ id: "previous", label: "Period before", color: "quiet" as const, line: "dashed" as const, points: days.map((d) => ({ x: d.date, y: d.previous })) }] : []),
					],
					x: { kind: "time", unit: "day" },
					legend: compare,
					width: chartWidth(theme, h.reads.report.width),
					height: 180,
					active: model.day,
					onSelect: (x) => EventMessage.ReadDay({ x }),
					locale,
					testID: "event-chart",
				})], "days"),
				Card(h, "Who sent it", [
					SegmentedControl(h, {
						label: "Break down by",
						size: "sm",
						fullWidth: true,
						value: model.dimension,
						options: breakdown.map((b) => ({ value: b.dimension, label: dimensionLabel(b.dimension) })),
						onChange: (dimension) => EventMessage.PickedDimension({ dimension }),
					}),
					PieChart(h, {
						label: `${summary.name} by ${dimensionLabel(model.dimension).toLowerCase()}`,
						data: rows.map((r) => ({ id: r.value, label: r.value, value: r.count })),
						center: "times",
						size: 160,
						locale,
						onSelect: (value) => EventMessage.PressedSlice({ value }),
						testID: "event-breakdown",
					}),
					h.text.style(s.hint).children("Press one to see only it in every report."),
				], "breakdown"),
				Card(h, "Latest", recent.length === 0
					? [h.text.style(s.hint).children("None in this period.")]
					: recent.map((o, i) => Row(h, { key: o.id, first: i === 0, title: o.userName, meta: `${dateTime(o.at, locale)}${o.detail === "" ? "" : ` · ${o.detail}`}` })), "recent"),
			),
		)
	},
})
