import * as Native from "@effect/ui-native/Native"
import { UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import type { ChartFormat, ChartSeries } from "../../../../charts/Data.ts"
import { daysBetween } from "../../../../dates/DateMath.ts"
import { localeRead } from "../../../../locale/labels.ts"
import { Button } from "../../../../native/Button.ts"
import { Callout } from "../../../../native/Callout.ts"
import { Chart } from "../../../../native/Chart.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { SegmentedControl } from "../../../../native/SegmentedControl.ts"
import { Skeleton } from "../../../../native/Skeleton.ts"
import { themeOf, themeSource } from "../../../../native/Theme.ts"
import { TileRow } from "../../../../native/TileRow.ts"
import { compact, day, localDate, money, number, percent, signedPercent } from "../../components/format.ts"
import type { Overview, Totals } from "../../domain/Analytics.ts"
import { GetOverview } from "../../queries/GetOverview.ts"
import { ReloadReports } from "../../queries/ReloadReports.ts"
import { Card, changeColor, chartWidth, Row, StatTile, styles } from "../parts.ts"
import { ReportKey, ReportMessage, reportSource } from "../report.ts"

// The overview on a phone: five numbers with their change and trend, the chosen metric by day with
// the period before dashed beside it, and the sources and pages behind them. Press a day to read
// it, then See only that day; press a source to narrow every report to it.

const OverviewMessage = UiSchema.TaggedEnum({
	PickedMetric: { metric: Schema.String },
	ReadDay: { x: Schema.Union([Schema.String, Schema.Number]) },
	PressedOnlyDay: { date: Schema.String },
	PressedSource: { source: Schema.String },
	PressedRetry: {},
})

const Metric = Schema.Literals(["revenue", "visitors", "signups"])
const metricLabels = { revenue: "Revenue", visitors: "Visitors", signups: "Signups" } as const
const usd: ChartFormat = { style: "currency", currency: "USD", digits: 0 }

const changeOf = (now: number, before: number) => (before === 0 ? undefined : (now - before) / before)

export const OverviewScreen = Native.component({
	name: "AnalyticsOverview",
	props: Schema.Struct({}),
	model: Schema.Struct({ metric: Metric, day: Schema.NullOr(Schema.String) }),
	message: OverviewMessage,
	reads: { theme: themeSource, report: reportSource },
	queries: { overview: { query: GetOverview, args: ({ reads }) => ({ range: reads.report.range, segment: reads.report.segment }) } },
}).make({
	init: () => ({ metric: "revenue", day: null }),
	update: {
		PickedMetric: ($, { metric }) => $.evolve({ metric: Schema.is(Metric)(metric) ? metric : "revenue" }),
		ReadDay: ($, { x }) => $.evolve({ day: String(x) }),
		PressedOnlyDay: ($, { date }) => $.evolve({ day: null }).send(ReportKey, ReportMessage.DrilledToDay({ date })),
		PressedSource: ($, { source }) => $.send(ReportKey, ReportMessage.DrilledToValue({ dimension: "source", value: source })),
		PressedRetry: ($) => $.run(ReloadReports.make()),
	},
	view: (h, model) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const locale = localeRead(h)?.locale ?? "en-US"
		const { range, compare } = h.reads.report
		const result = h.queries.overview
		const today = localDate(h.reads.report.now)
		if (AsyncResult.isFailure(result)) {
			return h.view.style(s.screen).children(h.view.style(s.content).children(
				Callout(h, { tone: "danger", title: "Couldn't load the overview." }, Button(h, { label: "Try again", onPress: OverviewMessage.PressedRetry() })),
			))
		}
		if (!AsyncResult.isSuccess(result)) {
			return h.view.style(s.screen).children(h.view.style(s.loading).prop("role", "progressbar").prop("accessibilityLabel", "Loading the overview").children(
				...[0, 1, 2].map((i) => h.view.key(`s${i}`).children(Skeleton(h, { shape: "rect", height: i === 0 ? 120 : 220 }))),
			))
		}
		const data: Overview = result.value
		if (!data.hasData) {
			return h.view.style(s.screen).children(EmptyState(h, { title: "No data yet", hint: "Add the tracking snippet to your site, from Settings in the browser. Numbers show here within a minute of the first visit." }))
		}
		const stat = (label: string, key: keyof Totals, format?: ChartFormat) => StatTile(h, {
			label,
			value: data.totals[key],
			...(format === undefined ? {} : { format }),
			change: compare ? changeOf(data.totals[key], data.previousTotals[key]) : undefined,
			trend: data.days.map((d) => (key === "conversion" ? (d.visitors === 0 ? null : d.signups / d.visitors) : d[key])),
			locale,
		})
		const single = daysBetween(range) === 1
		const metric = model.metric
		const series: ReadonlyArray<ChartSeries> = [
			{ id: metric, label: metricLabels[metric], points: data.days.map((d) => ({ x: d.date, y: d[metric] })) },
			...(compare ? [{ id: `${metric}-before`, label: "Period before", color: "quiet" as const, line: "dashed" as const, points: data.previous.slice(0, data.days.length).map((d, i) => ({ x: data.days[i]!.date, y: d[metric] })) }] : []),
		]
		const width = chartWidth(theme, h.reads.report.width)
		const reading = model.day !== null && data.days.some((d) => d.date === model.day) ? model.day : null
		return h.view.style(s.screen).children(
			h.scroll.style(s.scroll).contentContainerStyle(s.content).prop("testID", "overview").children(
				h.view.key("stats").children(TileRow(h, { label: "Key numbers", width: h.reads.report.width - theme.space.lg * 2, tiles: [
					stat("Visitors", "visitors"),
					stat("Daily active", "active"),
					stat("Signups", "signups"),
					stat("Conversion", "conversion", { style: "percent", digits: 2 }),
					stat("Revenue", "revenue", usd),
				] }),
				),
				Card(h, null, [
					SegmentedControl(h, {
						label: "Metric",
						size: "sm",
						fullWidth: true,
						value: metric,
						options: (["revenue", "visitors", "signups"] as const).map((m) => ({ value: m, label: metricLabels[m] })),
						onChange: (m) => OverviewMessage.PickedMetric({ metric: m }),
					}),
					Chart(h, {
						type: "area",
						label: `${metricLabels[metric]} by ${single ? "hour" : "day"}`,
						series,
						x: { kind: "time", unit: single ? "hour" : "day" },
						...(metric === "revenue" ? { format: usd } : {}),
						legend: compare,
						width,
						height: 200,
						active: reading,
						onSelect: (x) => OverviewMessage.ReadDay({ x }),
						empty: "Nothing recorded in this period.",
						locale,
						testID: "overview-chart",
					}),
					reading === null || single
						? h.text.style(s.hint).children(single ? "By hour." : "Press a day to read it.")
						: Button(h, { label: `See only ${day(reading, today, locale)}`, size: "sm", emphasis: "soft", onPress: OverviewMessage.PressedOnlyDay({ date: reading }) }),
				], "chart"),
				Card(h, "Sources", (data.sources).map((src, i) => Row(h, {
					key: src.source,
					first: i === 0,
					title: src.source,
					meta: `${percent(src.conversion, 2, locale)} convert`,
					value: number(src.visitors, locale),
					...(compare && src.change !== null ? { trail: h.text.style({ ...s.change, color: changeColor(theme, src.change) }).children(signedPercent(src.change, locale)) } : {}),
					onPress: OverviewMessage.PressedSource({ source: src.source }),
					label: `${src.source}, ${number(src.visitors, locale)} visitors, ${percent(src.conversion, 2, locale)} convert. Show only ${src.source}`,
				})), "sources"),
				Card(h, "Top pages", data.pages.map((p, i) => Row(h, {
					key: p.path,
					first: i === 0,
					title: p.path,
					meta: `${compact(p.views, locale)} views · ${percent(p.bounce, 0, locale)} bounce`,
					value: compact(p.visitors, locale),
				})), "pages"),
				h.text.key("sum").style(s.hint).children(`Revenue ${money(data.totals.revenue, locale)} from ${number(data.totals.signups, locale)} signups.`),
			),
		)
	},
})
