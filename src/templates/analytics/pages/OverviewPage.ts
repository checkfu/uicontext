import { Command, Component, UiSchema } from "effect/ui"
import { Html, HtmlFiles } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import * as Agent from "../../../agent/Agent.ts"
import { BarList } from "../../../BarList.ts"
import { Button } from "../../../Button.ts"
import { Chart } from "../../../charts/Chart.ts"
import type { ChartFormat, ChartSeries } from "../../../charts/Data.ts"
import { Stat } from "../../../charts/Stat.ts"
import { CopyButton } from "../../../CopyButton.ts"
import { DateRange, daysBetween, formatRange } from "../../../dates/DateMath.ts"
import { QueryView } from "../../../QueryView.ts"
import { EmptyState } from "../../../States.ts"
import { SegmentedControl } from "../../../SegmentedControl.ts"
import { sx } from "../../../Sx.ts"
import { color, corner, font, space, stroke, typography, family } from "../../../tokens.stylex.ts"
import { frame, FrameIcon } from "../../../AppFrame.ts"
import { toCsv } from "../components/csv.ts"
import { compact, money, number, percent, signedPercent } from "../components/format.ts"
import { Dimension, type Overview, project, Segment, type Totals } from "../domain/Analytics.ts"
import { GetOverview } from "../queries/GetOverview.ts"
import { ReloadReports } from "../queries/ReloadReports.ts"
import { settingsHref } from "../routes.ts"
import { AnalyticsLive } from "../services/Analytics.ts"
import { localeOf, localeSource } from "../../../Locale.ts"

// `/`: how the product is doing and why. Five numbers with their change against the period before
// and their trend; revenue and active users by day, with the period before as a dashed line; and the
// pages and sources behind them. Click a day on a chart to narrow every report to it, or a source to
// narrow the segment to it. Export downloads the days as CSV.

export const OverviewPageEvents = UiSchema.TaggedEnum({
	/** a chart's day was picked: narrow the period to it */
	RequestedDrillToDay: { date: Schema.String },
	/** a table's row was picked: narrow the segment to it */
	RequestedDrillToValue: { dimension: Dimension, value: Schema.String },
})

const OverviewPageMessage = UiSchema.TaggedEnum({
	PickedMetric: { metric: Schema.String },
	SelectedDay: { x: Schema.Union([Schema.String, Schema.Number]) },
	ClickedSource: { source: Schema.String },
	ClickedExport: {},
	ClickedRetry: {},
})

const Metric = Schema.Literals(["revenue", "visitors", "signups"])

/** Hands the period's days to the browser as a CSV file. */
const DownloadDays = Command.make("analytics/DownloadDays", { args: { name: Schema.String, csv: Schema.String } }, ({ name, csv }) =>
	HtmlFiles.download(new File([csv], name, { type: "text/csv" })).pipe(Effect.as(Component.noop)))

const narrow = "@container (max-width: 639px)"
const styles = stylex.create({
	body: { display: "grid", gap: space.lg, alignContent: "start", width: "100%", maxWidth: 1280, marginInline: "auto", boxSizing: "border-box", paddingBlock: space.xl,
		paddingInline: { default: space.xl, [narrow]: space.lg } },
	head: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.md, flexWrap: "wrap" },
	sub: { margin: 0, color: color.muted, fontSize: font.sm },
	stats: { display: "grid", gap: space.md,
		gridTemplateColumns: { default: "repeat(5, minmax(0, 1fr))", "@container (min-width: 640px) and (max-width: 1100px)": "repeat(3, minmax(0, 1fr))", "@container (max-width: 639px)": "repeat(2, minmax(0, 1fr))" } },
	grid: { display: "grid", gap: space.lg, gridTemplateColumns: { default: "minmax(0, 3fr) minmax(0, 2fr)", "@container (max-width: 980px)": "minmax(0, 1fr)" } },
	card: { display: "grid", gap: space.md, alignContent: "start", minWidth: 0, padding: { default: space.xl, [narrow]: space.lg }, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line,
		borderRadius: corner.card, backgroundColor: color.panel },
	cardHead: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.md, flexWrap: "wrap" },
	cardTitle: { margin: 0, fontSize: font.base, fontFamily: typography.cardTitleFamily, fontWeight: typography.cardTitleWeight, letterSpacing: typography.cardTitleTracking },
	hint: { margin: 0, fontSize: font.xs, color: color.faint },
	up: { color: color.success },
	down: { color: color.danger },
	muted: { color: color.faint },
	snippet: { margin: 0, padding: space.lg, borderRadius: corner.control, backgroundColor: color.raised, fontFamily: family.mono, fontSize: font.xs, overflowX: "auto", whiteSpace: "pre", textAlign: "start" },
	setup: { display: "grid", gap: space.lg, maxWidth: 640, marginInline: "auto", paddingBlock: space.xxl, textAlign: "center" },
	setupActions: { display: "flex", gap: space.sm, justifyContent: "center", flexWrap: "wrap" },
})

const OverviewProps = Schema.Struct({ range: DateRange, compare: Schema.Boolean, segment: Segment, now: Schema.String })
type OverviewProps = typeof OverviewProps.Type

const OverviewAgent = Agent.contract({
	component: "OverviewPage",
	message: OverviewPageMessage,
	id: () => "analytics-overview",
	label: () => "Overview",
	snapshot: { schema: Schema.Struct({ metric: Schema.String }), from: (model: { readonly metric: string }) => ({ metric: model.metric }) },
	actions: {
		PickedMetric: { description: "Chart revenue, visitors or signups" },
		SelectedDay: { description: "Narrow every report to one day, as an ISO date" },
		ClickedSource: { description: "Narrow the segment to one traffic source, such as Search" },
		ClickedExport: { description: "Download the period's daily numbers as CSV" },
	},
})

const snippet = `<script src="https://cdn.larkspur-analytics.example/v1.js"
  data-key="${project.key}" defer></script>`

const changeOf = (now: number, before: number) => (before === 0 ? undefined : (now - before) / before)

export const OverviewPageNoDeps = Html.component({
	name: "OverviewPage",
	props: OverviewProps,
	model: Schema.Struct({ metric: Metric }),
	message: OverviewPageMessage,
	events: OverviewPageEvents,
	reads: { locale: localeSource },
	queries: { overview: { query: GetOverview, args: ({ props }) => ({ range: props.range, segment: props.segment }) } },
}).make({
	init: () => ({ metric: "revenue" }),
	subscriptions: ($) => [OverviewAgent($)],
	update: {
		PickedMetric: ($, { metric }) => $.evolve({ metric: Schema.is(Metric)(metric) ? metric : "revenue" }),
		SelectedDay: ($, { x }) => {
			const date = typeof x === "number" ? new Date(x).toISOString().slice(0, 10) : x.slice(0, 10)
			return $.emit(OverviewPageEvents.RequestedDrillToDay({ date }))
		},
		ClickedSource: ($, { source }) => $.emit(OverviewPageEvents.RequestedDrillToValue({ dimension: "source", value: source })),
		ClickedRetry: ($) => $.run(ReloadReports.make()),
		ClickedExport: ($) => {
			if (!AsyncResult.isSuccess($.queries.overview)) return $.model
			const { days } = $.queries.overview.value
			const csv = toCsv(["Date", "Visitors", "Active users", "Signups", "Revenue (USD)"], days.map((d) => [d.date, d.visitors, d.active, d.signups, d.revenue]))
			return $.run(DownloadDays.make({ name: `${project.name.toLowerCase()}-overview-${$.props.range.start}-to-${$.props.range.end}.csv`, csv }))
		},
	},
	view: (h, model) => {
		const locale = localeOf(h, undefined) ?? "en-US"
		const { range, compare } = h.props
		const result = h.queries.overview
		const loading = !AsyncResult.isSuccess(result)
		const refreshing = AsyncResult.isSuccess(result) && result.waiting
		const data: Overview | undefined = AsyncResult.isSuccess(result) ? result.value : undefined
		const totals: Totals | undefined = data?.totals
		const before = data?.previousTotals
		const period = "vs previous period"
		const stat = (label: string, key: keyof Totals, format: ChartFormat | undefined, good: "up" | "down" = "up") => {
			const value = totals?.[key] ?? null
			const prior = before?.[key]
			const change = compare && value !== null && prior !== undefined
				// every change is relative, a rate's too: "−1.6%", never a difference in points
				? (() => { const c = changeOf(value, prior); return c === undefined ? undefined : { value: c, period } })()
				: undefined
			return Stat(h, {
				label, value, loading, locale: localeOf(h, undefined) ?? "en-US", good, ...(format === undefined ? {} : { format }), ...(change === undefined ? {} : { change }),
				...(data === undefined ? {} : { trend: data.days.map((d) => (key === "conversion" ? (d.visitors === 0 ? null : d.signups / d.visitors) : d[key])) }),
			})
		}
		const usd: ChartFormat = { style: "currency", currency: "USD", digits: 0 }
		const status = loading ? "loading" as const : refreshing ? "refreshing" as const : "ready" as const
		const single = daysBetween(range) === 1
		const seriesOf = (key: "revenue" | "visitors" | "signups" | "active", label: string): ReadonlyArray<ChartSeries> => data === undefined ? [] : [
			{ id: key, label: `${label}, ${formatRange(range, localeOf(h, undefined) ?? "en-US")}`, points: data.days.map((d) => ({ x: d.date, y: d[key] })) },
			...(compare ? [{ id: `${key}-before`, label: "Period before", color: "quiet" as const, line: "dashed" as const,
				points: data.previous.slice(0, data.days.length).map((d, i) => ({ x: data.days[i]!.date, y: d[key] })) }] : []),
		]
		const metricLabel = { revenue: "Revenue", visitors: "Visitors", signups: "Signups" }[model.metric]
		const onChart = { Highlighted: () => undefined, RequestedSelect: ({ x }: { readonly x: string | number }) => OverviewPageMessage.SelectedDay({ x }), RequestedToggle: () => undefined, RequestedRetry: () => undefined }
		const body = () => h.div.attrs(sx(styles.body)).children(
			h.div.attrs({ role: "group", "aria-label": "Key numbers", "aria-busy": loading || refreshing ? "true" : undefined, ...sx(styles.stats) }).children(
				stat("Visitors", "visitors", undefined),
				stat("Daily active users", "active", undefined),
				stat("Signups", "signups", undefined),
				stat("Conversion", "conversion", { style: "percent", digits: 2 }),
				stat("Revenue", "revenue", usd),
			),
			h.div.attrs(sx(styles.grid)).children(
				h.section.attrs({ "aria-labelledby": "main-chart", ...sx(styles.card) }).children(
					h.div.attrs(sx(styles.cardHead)).children(
						h.h2.attrs({ id: "main-chart", ...sx(styles.cardTitle) }).children(metricLabel),
						SegmentedControl(h, { label: "Metric", size: "sm", value: model.metric,
							options: [{ value: "revenue", label: "Revenue" }, { value: "visitors", label: "Visitors" }, { value: "signups", label: "Signups" }],
							onChange: (metric) => OverviewPageMessage.PickedMetric({ metric }) }),
					),
					Chart(h, { key: `main:${model.metric}`, props: { type: "area", label: `${metricLabel} by ${single ? "hour" : "day"}`, series: seriesOf(model.metric, metricLabel), x: { kind: "time", unit: single ? "hour" : "day" },
						...(model.metric === "revenue" ? { format: usd } : {}), status, height: 280, empty: "Nothing recorded in this period.", locale: localeOf(h, undefined) ?? "en-US" }, onEmit: onChart }),
					h.p.attrs(sx(styles.hint)).children(single ? "By hour." : "Click a day to see only that day."),
				),
				h.section.attrs({ "aria-labelledby": "active-chart", ...sx(styles.card) }).children(
					h.h2.attrs({ id: "active-chart", ...sx(styles.cardTitle) }).children("Daily active users"),
					Chart(h, { key: "active", props: { type: "line", label: "Daily active users", series: seriesOf("active", "Active users"), x: { kind: "time", unit: single ? "hour" : "day" },
						status, height: 280, legend: false, empty: "Nothing recorded in this period.", locale: localeOf(h, undefined) ?? "en-US" }, onEmit: onChart }),
				),
			),
			h.div.attrs(sx(styles.grid)).children(
				h.section.attrs({ "aria-labelledby": "top-pages", ...sx(styles.card) }).children(
					h.h2.attrs({ id: "top-pages", ...sx(styles.cardTitle) }).children("Top pages"),
					BarList(h, {
						label: "Top pages",
						headings: ["Page", "Visitors", "Views", "Bounce"],
						sorted: false,
						format: compact,
						items: (data?.pages ?? []).map((p) => ({ id: p.path, label: p.path, value: p.visitors, columns: [compact(p.views, locale), percent(p.bounce, 0, locale)] })),
					}),
				),
				h.section.attrs({ "aria-labelledby": "top-sources", ...sx(styles.card) }).children(
					h.div.attrs(sx(styles.cardHead)).children(
						h.h2.attrs({ id: "top-sources", ...sx(styles.cardTitle) }).children("Sources"),
						h.p.attrs(sx(styles.hint)).children("Click one to filter by it"),
					),
					BarList(h, {
						label: "Sources",
						headings: compare ? ["Source", "Visitors", "Conversion", "Change"] : ["Source", "Visitors", "Conversion"],
						sorted: false,
						format: number,
						onSelect: (source) => OverviewPageMessage.ClickedSource({ source }),
						items: (data?.sources ?? []).map((s) => ({
							id: s.source,
							label: s.source,
							value: s.visitors,
							columns: [
								percent(s.conversion, 2, locale),
								compare && h.span.attrs(sx(s.change === null ? styles.muted : s.change >= 0 ? styles.up : styles.down)).children(s.change === null ? "—" : signedPercent(s.change, locale)),
							].filter((c) => c !== false),
						})),
					}),
				),
			),
			h.div.attrs(sx(styles.head)).children(
				h.p.attrs(sx(styles.sub)).children(data === undefined ? "" : `Revenue ${money(data.totals.revenue, locale)} from ${number(data.totals.signups, locale)} signups in ${formatRange(range, localeOf(h, undefined) ?? "en-US")}.`),
				Button(h, { size: "sm" }).attrs({ disabled: loading ? "" : undefined }).on("click", OverviewPageMessage.ClickedExport()).children(FrameIcon(h, "download"), "Export CSV"),
			),
		)
		return h.div.attrs(sx(frame.scroll)).children(QueryView(h, result, {
			label: "Loading the overview",
			fill: true,
			loading: body,
			isEmpty: (o) => !o.hasData,
			empty: () => Setup(h),
			copy: { Unreachable: "Couldn’t load the overview." },
			retry: OverviewPageMessage.ClickedRetry(),
			ready: body,
		}))
	},
})

/** A project that hasn't sent anything yet: how to start. */
const Setup = <M>(h: Html.H<M>) =>
	h.div.attrs(sx(styles.setup)).children(
		EmptyState(h, { headingLevel: 2, icon: "◔", title: "No data yet", hint: `Add this snippet to every page of your site. Numbers show here within a minute of the first visit.` }),
		h.pre.attrs(sx(styles.snippet)).children(snippet),
		h.div.attrs(sx(styles.setupActions)).children(
			CopyButton(h, { props: { value: snippet, label: "Copy snippet", accessibleName: "Copy the tracking snippet" } }),
			h.a.attrs({ href: settingsHref("keys") }).children("Manage API keys"),
		),
	)

export const OverviewPage = OverviewPageNoDeps.pipe(Component.provide(GetOverview.layer.pipe(Layer.provide(AnalyticsLive))))
