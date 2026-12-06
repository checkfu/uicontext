import { Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import * as Agent from "../../../../agent/Agent.ts"
import { Chart } from "../../../../charts/Chart.ts"
import type { ChartSeries } from "../../../../charts/Data.ts"
import { Stat } from "../../../../charts/Stat.ts"
import { addMonths, DateRange, formatRange, previousPeriod, startOfMonth } from "../../../../dates/DateMath.ts"
import { DateRangePicker } from "../../../../DateRangePicker.ts"
import { SegmentedControl } from "../../../../SegmentedControl.ts"
import { Avatar } from "../../../../Avatar.ts"
import { Table } from "../../../../Table.ts"
import { QueryView } from "../../../../QueryView.ts"
import { EmptyState } from "../../../../States.ts"
import { sx } from "../../../../Sx.ts"
import { color, corner, font, space, stroke } from "../../../../tokens.stylex.ts"
import { frame, PageBar } from "../../../../AppFrame.ts"
import { count, daysBetween, localDate, money, percentOf } from "../../components/format.ts"
import { type Deal, isOpen, stages, team, weighted } from "../../domain/Crm.ts"
import { ListDeals } from "../../queries/ListDeals.ts"
import { ReloadCrm } from "../../queries/ReloadCrm.ts"
import { CrmRoute, SIDEBAR } from "../../routes.ts"
import { CrmLive } from "../../services/Crm.ts"
import { formatTime } from "../../../../domain/Time.ts"
import { localeOf, localeSource } from "../../../../Locale.ts"

// `/reports`: how sales is doing over a period. Won and lost by month, the open pipeline by stage,
// the win rate and how long a deal takes to win, against the period before, and each teammate's
// numbers. Everything is computed from the deals, so a backend only has to list them.

const ReportsPageMessage = UiSchema.TaggedEnum({
	PickedRange: { range: DateRange },
	PickedMeasure: { measure: Schema.String },
	ClickedRetry: {},
})

const Measure = Schema.Literals(["amount", "count"])

const narrow = "@container (max-width: 760px)"
const styles = stylex.create({
	body: { display: "grid", gap: space.xl, width: "100%", maxWidth: 1180, marginInline: "auto", boxSizing: "border-box", paddingBlock: space.xl,
		paddingInline: { default: space.xl, [narrow]: space.lg } },
	sections: { display: "grid", gap: space.md },
	head: { display: "flex", alignItems: "end", justifyContent: "space-between", gap: space.md, flexWrap: "wrap" },
	title: { margin: 0, fontSize: font.xl, fontWeight: 600, letterSpacing: "-0.01em" },
	sub: { margin: 0, color: color.muted, fontSize: font.sm },
	stats: { display: "grid", gridTemplateColumns: { default: "repeat(4, minmax(0, 1fr))", "@container (max-width: 980px)": "repeat(2, minmax(0, 1fr))" }, gap: space.md },
	grid: { display: "grid", gridTemplateColumns: { default: "minmax(0, 3fr) minmax(0, 2fr)", "@container (max-width: 980px)": "minmax(0, 1fr)" }, gap: space.md },
	card: { display: "grid", gap: space.md, alignContent: "start", minWidth: 0, padding: space.xl, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line,
		borderRadius: corner.card, backgroundColor: color.panel },
	cardHead: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.md, flexWrap: "wrap" },
	cardTitle: { margin: 0, fontSize: font.base, fontWeight: 600 },
	cardHint: { margin: 0, fontSize: font.sm, color: color.muted },
	who: { display: "flex", alignItems: "center", gap: space.sm, textAlign: "start", minWidth: 0 },
})

const months = (range: DateRange) => {
	const out: Array<string> = []
	for (let m = startOfMonth(range.start); m <= range.end; m = addMonths(m, 1)) out.push(m.slice(0, 7))
	return out
}
const monthLabel = (ym: string, locale: string) => formatTime(`${ym}-15T12:00:00Z`, { locale }, { month: "short", year: "2-digit", timeZone: "UTC" })

/** Won and lost deals that closed in `range`, and the numbers every card reads. */
const summarize = (deals: ReadonlyArray<Deal>, range: DateRange) => {
	const closed = deals.filter((d) => !isOpen(d.stage) && d.closeDate >= range.start && d.closeDate <= range.end)
	const won = closed.filter((d) => d.stage === "won")
	const lost = closed.filter((d) => d.stage === "lost")
	const cycles = won.map((d) => daysBetween(d.createdAt, d.closedAt ?? d.createdAt)).filter((n) => n >= 0)
	return {
		won, lost,
		wonAmount: won.reduce((s, d) => s + (d.amount ?? 0), 0),
		winRate: closed.length === 0 ? null : won.length / closed.length,
		cycle: cycles.length === 0 ? null : Math.round(cycles.reduce((s, n) => s + n, 0) / cycles.length),
	}
}

const change = (now: number | null, before: number | null) => (now === null || before === null || before === 0 ? undefined : (now - before) / before)

const ReportsPageAgent = Agent.contract({
	component: "ReportsPage",
	message: ReportsPageMessage,
	id: () => "crm-reports",
	label: () => "Reports",
	snapshot: { schema: Schema.Struct({ range: Schema.NullOr(DateRange) }), from: (model: { readonly range: DateRange | null }) => ({ range: model.range }) },
	actions: {
		PickedRange: { description: "Report on deals closed between two ISO dates, { start, end }" },
		PickedMeasure: { description: "Chart won and lost deals by amount or by count" },
	},
})

export const ReportsPageNoDeps = Html.component({
	name: "ReportsPage",
	props: Schema.Struct({ now: Schema.String }),
	model: Schema.Struct({ range: Schema.NullOr(DateRange), measure: Measure }),
	message: ReportsPageMessage,
	reads: { locale: localeSource },
	queries: { deals: { query: ListDeals, args: () => ({}) } },
}).make({
	init: () => ({ range: null, measure: "amount" }),
	subscriptions: ($) => [ReportsPageAgent($)],
	update: {
		PickedRange: ($, { range }) => $.evolve({ range }),
		PickedMeasure: ($, { measure }) => $.evolve({ measure: Schema.is(Measure)(measure) ? measure : "amount" }),
		ClickedRetry: ($) => $.run(ReloadCrm.make()),
	},
	view: (h, model) => {
		const today = localDate(h.props.now)
		const locale = localeOf(h, undefined) ?? "en-US"
		// the last twelve whole months and this one, by default
		const range = model.range ?? { start: startOfMonth(addMonths(today, -11)), end: today }
		const result = h.queries.deals
		const deals = AsyncResult.getOrElse(result, () => [])
		const loading = !AsyncResult.isSuccess(result)
		const now = summarize(deals, range)
		const before = summarize(deals, previousPeriod(range))
		const period = "vs the period before"
		const byMonth = months(range)
		const value = (list: ReadonlyArray<Deal>) => (model.measure === "amount" ? list.reduce((s, d) => s + (d.amount ?? 0), 0) : list.length)
		const outcomeSeries: ReadonlyArray<ChartSeries> = [
			{ id: "won", label: "Won", color: 3, points: byMonth.map((m) => ({ x: monthLabel(m, locale), y: value(now.won.filter((d) => d.closeDate.startsWith(m))) })) },
			{ id: "lost", label: "Lost", color: 8, points: byMonth.map((m) => ({ x: monthLabel(m, locale), y: value(now.lost.filter((d) => d.closeDate.startsWith(m))) })) },
		]
		const open = deals.filter((d) => isOpen(d.stage))
		const stageSeries: ReadonlyArray<ChartSeries> = [
			{ id: "amount", label: "Amount", color: 1, points: stages.filter((s) => s.open).map((s) => ({ x: s.label, y: open.filter((d) => d.stage === s.value).reduce((t, d) => t + (d.amount ?? 0), 0) })) },
			{ id: "weighted", label: "Weighted", color: "quiet", points: stages.filter((s) => s.open).map((s) => ({ x: s.label, y: Math.round(open.filter((d) => d.stage === s.value).reduce((t, d) => t + weighted(d), 0)) })) },
		]
		const quarterly = byMonth.map((m) => {
			const closed = [...now.won, ...now.lost].filter((d) => d.closeDate.startsWith(m))
			return { x: monthLabel(m, locale), y: closed.length === 0 ? null : closed.filter((d) => d.stage === "won").length / closed.length }
		})
		const sizes = [
			{ label: "Under $25K", test: (d: Deal) => (d.amount ?? 0) < 25000 },
			{ label: "$25K–$75K", test: (d: Deal) => (d.amount ?? 0) >= 25000 && (d.amount ?? 0) < 75000 },
			{ label: "$75K and up", test: (d: Deal) => (d.amount ?? 0) >= 75000 },
		]
		const cycleSeries: ReadonlyArray<ChartSeries> = [{ id: "days", label: "Days to win", color: 7, format: { style: "unit", unit: "day", digits: 0 }, points: sizes.map((s) => {
			const list = now.won.filter(s.test).map((d) => daysBetween(d.createdAt, d.closedAt ?? d.createdAt))
			return { x: s.label, y: list.length === 0 ? null : Math.round(list.reduce((a, b) => a + b, 0) / list.length) }
		}) }]
		const money0 = { style: "currency", currency: "USD", digits: 0 } as const
		const chartStatus = loading ? "loading" as const : "ready" as const
		const noop = { Highlighted: () => undefined, RequestedSelect: () => undefined, RequestedToggle: () => undefined, RequestedRetry: () => undefined }
		const sections = () => h.div.attrs(sx(styles.sections)).children(
			h.div.attrs({ role: "group", "aria-label": "Summary", ...sx(styles.stats) }).children(
				Stat(h, { label: "Won", value: loading ? null : now.wonAmount, loading, format: money0, change: (() => { const c = change(now.wonAmount, before.wonAmount); return c === undefined ? undefined : { value: c, period } })(), locale: localeOf(h, undefined) ?? "en-US" }),
				Stat(h, { label: "Deals won", value: loading ? null : now.won.length, loading, change: (() => { const c = change(now.won.length, before.won.length); return c === undefined ? undefined : { value: c, period } })(), locale: localeOf(h, undefined) ?? "en-US" }),
				Stat(h, { label: "Win rate", value: now.winRate, loading, format: { style: "percent", digits: 0 },
					change: now.winRate === null || before.winRate === null ? undefined : { value: now.winRate - before.winRate, period, as: "absolute" }, locale: localeOf(h, undefined) ?? "en-US" }),
				Stat(h, { label: "Days to win", value: now.cycle, loading, format: { style: "unit", unit: "day", digits: 0 }, good: "down",
					change: (() => { const c = change(now.cycle, before.cycle); return c === undefined ? undefined : { value: c, period } })(), locale: localeOf(h, undefined) ?? "en-US" }),
			),
			h.div.attrs(sx(styles.grid)).children(
				h.section.attrs({ "aria-labelledby": "won-lost", ...sx(styles.card) }).children(
					h.div.attrs(sx(styles.cardHead)).children(
						h.h2.attrs({ id: "won-lost", ...sx(styles.cardTitle) }).children("Won and lost by month"),
						SegmentedControl(h, { label: "Measure", size: "sm", value: model.measure, options: [{ value: "amount", label: "Amount" }, { value: "count", label: "Deals" }],
							onChange: (measure) => ReportsPageMessage.PickedMeasure({ measure }) }),
					),
					Chart(h, { key: `won-lost:${model.measure}`, props: { type: "bar", label: "Won and lost by month", series: outcomeSeries, status: chartStatus, height: 260,
						...(model.measure === "amount" ? { format: money0 } : {}), empty: "No deals closed in this period.", locale: localeOf(h, undefined) ?? "en-US" }, onEmit: noop }),
				),
				h.section.attrs({ "aria-labelledby": "by-stage", ...sx(styles.card) }).children(
					h.div.attrs(sx(styles.cardHead)).children(
						h.h2.attrs({ id: "by-stage", ...sx(styles.cardTitle) }).children("Open pipeline by stage"),
						h.p.attrs(sx(styles.cardHint)).children(count(open.length, "open deal", "open deals", locale)),
					),
					Chart(h, { key: "by-stage", props: { type: "bar", horizontal: true, label: "Open pipeline by stage", series: stageSeries, format: money0, status: chartStatus, height: 260,
						empty: "No open deals.", locale: localeOf(h, undefined) ?? "en-US" }, onEmit: noop }),
				),
				h.section.attrs({ "aria-labelledby": "win-rate", ...sx(styles.card) }).children(
					h.h2.attrs({ id: "win-rate", ...sx(styles.cardTitle) }).children("Win rate by month"),
					Chart(h, { key: "win-rate", props: { type: "line", label: "Win rate by month", series: [{ id: "rate", label: "Win rate", color: 3, points: quarterly }], markers: true,
						format: { style: "percent", digits: 0 }, status: chartStatus, height: 220, legend: false, empty: "No deals closed in this period.", locale: localeOf(h, undefined) ?? "en-US" }, onEmit: noop }),
				),
				h.section.attrs({ "aria-labelledby": "cycle", ...sx(styles.card) }).children(
					h.h2.attrs({ id: "cycle", ...sx(styles.cardTitle) }).children("Days to win, by deal size"),
					Chart(h, { key: "cycle", props: { type: "bar", label: "Days to win, by deal size", series: cycleSeries, status: chartStatus, height: 220, legend: false,
						format: { style: "unit", unit: "day", digits: 0 }, empty: "No deals won in this period.", locale: localeOf(h, undefined) ?? "en-US" }, onEmit: noop }),
				),
			),
			h.section.attrs({ "aria-labelledby": "by-owner", ...sx(styles.card) }).children(
				h.h2.attrs({ id: "by-owner", ...sx(styles.cardTitle) }).children("By teammate"),
				Table(h, {
					label: "By teammate",
					density: "compact",
					empty: "No teammates yet.",
					rows: team.map((t) => ({ t, s: summarize(deals.filter((d) => d.owner === t.id), range), pipe: open.filter((d) => d.owner === t.id).reduce((x, d) => x + (d.amount ?? 0), 0) })),
					rowKey: ({ t }) => t.id,
					columns: [
						{ key: "who", heading: "Teammate", rowHeader: true, cell: ({ t }) => h.span.attrs(sx(styles.who)).children(Avatar(h, { id: t.id, name: t.name, size: "sm", decorative: true }), t.name) },
						{ key: "won", heading: "Won", numeric: true, cell: ({ s }) => money(s.wonAmount, locale) },
						{ key: "deals", heading: "Deals won", numeric: true, optional: true, cell: ({ s }) => String(s.won.length) },
						{ key: "rate", heading: "Win rate", numeric: true, optional: true, cell: ({ s }) => (s.winRate === null ? "—" : percentOf(s.winRate, locale)) },
						{ key: "pipeline", heading: "Open pipeline", numeric: true, cell: ({ pipe }) => money(pipe, locale) },
					],
				}),
			),
		)
		return h.div.attrs(sx(frame.page)).children(
			PageBar(h, { sidebarId: SIDEBAR, trail: [{ label: "Sales", href: CrmRoute.print(CrmRoute.Pipeline()) }, { label: "Reports" }] }),
			h.div.attrs(sx(frame.scroll)).children(h.div.attrs(sx(styles.body)).children(
				h.div.attrs(sx(styles.head)).children(
					h.div.children(
						h.h1.attrs(sx(styles.title)).children("Sales report"),
						h.p.attrs(sx(styles.sub)).children(`Deals closed ${formatRange(range, localeOf(h, undefined) ?? "en-US")}`),
					),
					DateRangePicker(h, {
						props: { label: "Closed between", hideLabel: true, value: range, today, locale: localeOf(h, undefined) ?? "en-US", max: today, presets: ["this-month", "last-month", "this-quarter", "last-quarter"] },
						onEmit: { RequestedChange: ({ value }) => ReportsPageMessage.PickedRange({ range: value }) },
					}),
				),
				QueryView(h, result, {
					label: "Loading the report",
					fill: true,
					loading: () => sections(),
					isEmpty: (all) => all.length === 0,
					empty: () => EmptyState(h, { heading: "h2", title: "Nothing to report yet", hint: "Reports fill in as deals are won and lost.", actions: [h.a.attrs({ href: CrmRoute.print(CrmRoute.Pipeline()) }).children("Go to the pipeline")] }),
					copy: { Unreachable: "Couldn’t load the report." },
					retry: ReportsPageMessage.ClickedRetry(),
					ready: () => sections(),
				}),
			)),
		)
	},
})

export const ReportsPage = ReportsPageNoDeps.pipe(Component.provide(ListDeals.layer.pipe(Layer.provide(CrmLive))))
