import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { localeRead } from "../../../../locale/labels.ts"
import { Chart } from "../../../../native/Chart.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { PieChart } from "../../../../native/PieChart.ts"
import { SegmentedControl } from "../../../../native/SegmentedControl.ts"
import { Sparkline } from "../../../../native/Sparkline.ts"
import { TextField } from "../../../../native/TextField.ts"
import { PageProp, pageScroll } from "../../../../native/LargeTitle.ts"
import { type Theme, themeOf, themeSource } from "../../../../native/Theme.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { compact, dateTime, number, signedPercent } from "../../components/format.ts"
import { Dimension, dimensionLabel } from "../../domain/Analytics.ts"
import { GetEvent } from "../../queries/GetEvent.ts"
import { ListEvents } from "../../queries/ListEvents.ts"
import { ReloadReports } from "../../queries/ReloadReports.ts"
import { AnalyticsRoute } from "../../routes.ts"
import { Card, changeColor, chartWidth, Row, styles } from "../parts.ts"
import { ReportKey, ReportMessage, reportSource } from "../report.ts"

// Events on a phone: every event the product sends, its count, change and trend, narrowed by a
// search of names and descriptions; an event opens
// with its count by day beside the period before, who sent it by country, device, source or plan,
// and the latest few. Press a slice's row to narrow every report to it.

const EventsMessage = UiSchema.TaggedEnum({
	PressedEvent: { name: Schema.String },
	PressedRetry: {},
	TypedSearch: { query: Schema.String },
})

export const EventsScreen = Native.component({
	name: "AnalyticsEvents",
	props: Schema.Struct({}),
	model: Schema.Struct({ query: Schema.String }),
	message: EventsMessage,
	reads: { theme: themeSource, report: reportSource },
	queries: { events: { query: ListEvents, args: ({ reads }) => ({ range: reads.report.range, segment: reads.report.segment }) } },
}).make({
	init: () => ({ query: "" }),
	update: {
		PressedEvent: ($, { name }) => $.run(Router.push(AnalyticsRoute, AnalyticsRoute.Event({ params: { name } })).pipe(Command.asNoop)),
		PressedRetry: ($) => $.run(ReloadReports.make()),
		TypedSearch: ($, { query }) => $.evolve({ query }),
	},
	view: (h, model) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const locale = localeRead(h)?.locale ?? "en-US"
		const result = h.queries.events
		if (!AsyncResult.isSuccess(result)) return h.view.style(s.screen).children(QueryView(h, result, { label: "Loading events", fill: true, retry: EventsMessage.PressedRetry(), ready: () => null }))
		const events = result.value
		if (events.length === 0) return h.view.style(s.screen).children(EmptyState(h, { title: "No events in this period", hint: "Pick a longer period, or clear the segment." }))
		const needle = model.query.trim().toLowerCase()
		const shown = events.filter((e) => needle === "" || `${e.name} ${e.description}`.toLowerCase().includes(needle))
		return h.view.style(s.screen).children(
			h.scroll.style(s.scroll).contentContainerStyle(s.content).keyboardShouldPersistTaps("handled").children(
				TextField(h, { key: "search", label: "Search events", value: model.query, placeholder: "Name or description", onChange: (query) => EventsMessage.TypedSearch({ query }), returnKey: "search", autoCapitalize: "none", testID: "events-search" }),
				shown.length === 0
					? EmptyState(h, { title: "No events match", hint: `Nothing matches “${model.query.trim()}”.` })
					: Card(h, null, shown.map((e, i) => {
					const change = h.reads.report.compare && e.previous > 0 ? (e.count - e.previous) / e.previous : null
					return Row(h, {
						key: e.name,
						last: i === shown.length - 1,
						inset: 48 + themeOf(h).space.md,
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

/** How far an event's page scrolls before its name is under the bar: the padding, the card's edge and its first line. */
export const eventTitlePast = (t: Theme) => t.space.lg * 2 + t.stroke.hairline + t.type.control.lineHeight

export const EventScreen = Native.component({
	name: "AnalyticsEvent",
	props: Schema.Struct({ name: Schema.String, page: Schema.optional(PageProp) }),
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
		if (!AsyncResult.isSuccess(result)) return h.view.style(s.screen).children(QueryView(h, result, { label: "Loading the event", fill: true, retry: EventMessage.PressedRetry(), ready: () => null }))
		const { summary, days, breakdown, recent } = result.value
		const compare = h.reads.report.compare
		const change = compare && summary.previous > 0 ? (summary.count - summary.previous) / summary.previous : null
		const rows = breakdown.find((b) => b.dimension === model.dimension)?.rows ?? []
		return h.view.style(s.screen).children(
			h.scroll.style(s.scroll).contentContainerStyle(s.content).pipe(pageScroll(h, h.props.page)).children(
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
					: recent.map((o, i) => Row(h, { key: o.id, last: i === recent.length - 1, title: o.userName, meta: `${dateTime(o.at, locale)}${o.detail === "" ? "" : ` · ${o.detail}`}` })), "recent"),
			),
		)
	},
})
