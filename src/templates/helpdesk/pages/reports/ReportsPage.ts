import { Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import * as Agent from "../../../../agent/Agent.ts"
import { Chart } from "../../../../charts/Chart.ts"
import type { ChartSeries } from "../../../../charts/Data.ts"
import { PieChart } from "../../../../charts/PieChart.ts"
import { Stat } from "../../../../charts/Stat.ts"
import { addDays, DateRange, daysBetween, epochDay, formatRange, fromEpochDay } from "../../../../dates/DateMath.ts"
import { DateRangePicker } from "../../../../DateRangePicker.ts"
import { QueryView } from "../../../../QueryView.ts"
import { EmptyState } from "../../../../States.ts"
import { sx } from "../../../../Sx.ts"
import { color, corner, font, space, stroke } from "../../../../tokens.stylex.ts"
import { frame, PageBar } from "../../../../AppFrame.ts"
import { count, duration, localDate } from "../../components/format.ts"
import { ChannelId, channelLabels, type SlaPolicy, type TicketFact } from "../../domain/Helpdesk.ts"
import { GetSettings } from "../../queries/GetSettings.ts"
import { ListFacts } from "../../queries/ListFacts.ts"
import { ReloadDesk } from "../../queries/ReloadDesk.ts"
import { HelpdeskRoute, SIDEBAR } from "../../routes.ts"
import { HelpdeskLive } from "../../services/Helpdesk.ts"
import { localeOf, localeSource } from "../../../../Locale.ts"

// `/reports`: how support is doing over a period, against the period before. How fast customers
// hear back and get an answer, how they rate it, where tickets come from, and whether the backlog
// is growing. Everything is counted from one list of ticket facts, so a backend only has to list them.

const ReportsPageMessage = UiSchema.TaggedEnum({ PickedRange: { range: DateRange }, ClickedRetry: {} })

const narrow = "@container (max-width: 760px)"
const styles = stylex.create({
	body: { display: "grid", gap: space.xl, width: "100%", maxWidth: 1180, marginInline: "auto", boxSizing: "border-box", paddingBlock: space.xl, paddingInline: { default: space.xl, [narrow]: space.md } },
	head: { display: "flex", alignItems: "end", justifyContent: "space-between", gap: space.md, flexWrap: "wrap" },
	title: { margin: 0, fontSize: font.xl, fontWeight: 600, letterSpacing: "-0.01em" },
	sub: { margin: 0, color: color.muted, fontSize: font.sm },
	stats: { display: "grid", gridTemplateColumns: { default: "repeat(4, minmax(0, 1fr))", "@container (max-width: 980px)": "repeat(2, minmax(0, 1fr))" }, gap: space.md },
	grid: { display: "grid", gridTemplateColumns: { default: "minmax(0, 3fr) minmax(0, 2fr)", "@container (max-width: 980px)": "minmax(0, 1fr)" }, gap: space.md },
	card: { display: "grid", gap: space.md, alignContent: "start", minWidth: 0, padding: { default: space.xl, [narrow]: space.lg }, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line,
		borderRadius: corner.card, backgroundColor: color.panel },
	cardTitle: { margin: 0, fontSize: font.base, fontWeight: 600 },
	cardHint: { margin: 0, fontSize: font.sm, color: color.muted },
	sections: { display: "grid", gap: space.md },
})

const median = (values: ReadonlyArray<number>) => {
	if (values.length === 0) return null
	const sorted = [...values].sort((a, b) => a - b)
	const mid = Math.floor(sorted.length / 2)
	return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2
}
const within = (iso: string | null, range: DateRange) => iso !== null && localDate(iso) >= range.start && localDate(iso) <= range.end
const previous = (range: DateRange): DateRange => {
	const days = daysBetween(range)
	return { start: addDays(range.start, -days), end: addDays(range.start, -1) }
}

/** The numbers every card reads, for one period. */
const summarize = (facts: ReadonlyArray<TicketFact>, range: DateRange) => {
	const created = facts.filter((f) => within(f.createdAt, range))
	const solved = facts.filter((f) => within(f.solvedAt, range))
	const rated = solved.filter((f) => f.rating !== null)
	return {
		created,
		solved,
		firstReply: median(created.flatMap((f) => (f.firstReply === null ? [] : [f.firstReply]))),
		resolution: median(solved.map((f) => (Date.parse(f.solvedAt!) - Date.parse(f.createdAt)) / 60_000)),
		csat: rated.length === 0 ? null : rated.filter((f) => f.rating === "good").length / rated.length,
		rated: rated.length,
	}
}
const change = (now: number | null, before: number | null, period: string) =>
	now === null || before === null || before === 0 ? undefined : { value: (now - before) / before, period }

const ReportsPageAgent = Agent.contract({
	component: "ReportsPage", message: ReportsPageMessage, id: () => "helpdesk-reports", label: () => "Reports",
	snapshot: { schema: Schema.Struct({ range: Schema.NullOr(DateRange) }), from: (model: { readonly range: DateRange | null }) => ({ range: model.range }) },
	actions: { PickedRange: { description: "Report on tickets between two ISO dates, { start, end }" } },
})

export const ReportsPageNoDeps = Html.component({
	name: "ReportsPage",
	props: Schema.Struct({ now: Schema.String }),
	model: Schema.Struct({ range: Schema.NullOr(DateRange) }),
	message: ReportsPageMessage,
	reads: { locale: localeSource },
	queries: { facts: { query: ListFacts, args: () => ({}) }, settings: { query: GetSettings, args: () => ({}) } },
}).make({
	init: () => ({ range: null }),
	subscriptions: ($) => [ReportsPageAgent($)],
	update: {
		PickedRange: ($, { range }) => $.evolve({ range }),
		ClickedRetry: ($) => $.run(ReloadDesk.make()),
	},
	view: (h, model) => {
		const today = localDate(h.props.now)
		const locale = localeOf(h, undefined) ?? "en-US"
		// the last 30 days, today included, by default
		const range = model.range ?? { start: addDays(today, -29), end: today }
		const result = h.queries.facts
		const facts = AsyncResult.getOrElse(result, () => [])
		const loading = !AsyncResult.isSuccess(result)
		const slas: ReadonlyArray<SlaPolicy> = AsyncResult.isSuccess(h.queries.settings) ? h.queries.settings.value.slas : []
		const now = summarize(facts, range)
		const before = summarize(facts, previous(range))
		const period = "vs the period before"
		const days = Math.max(1, daysBetween(range))
		// a long period reads better by week
		const step = days > 45 ? 7 : 1
		const buckets: Array<{ readonly start: string; readonly end: string }> = []
		for (let d = epochDay(range.start); d <= epochDay(range.end); d += step) buckets.push({ start: fromEpochDay(d), end: fromEpochDay(Math.min(epochDay(range.end), d + step - 1)) })
		const x = (b: { readonly start: string }) => Date.parse(`${b.start}T12:00:00Z`)
		const inBucket = (iso: string | null, b: { readonly start: string; readonly end: string }) => iso !== null && localDate(iso) >= b.start && localDate(iso) <= b.end
		const volume: ReadonlyArray<ChartSeries> = ChannelId.literals.map((c, i) => ({
			id: c, label: channelLabels[c], color: ([1, 2, 4] as const)[i]!,
			points: buckets.map((b) => ({ x: x(b), y: now.created.filter((f) => f.channel === c && inBucket(f.createdAt, b)).length })),
		}))
		const replyTimes: ReadonlyArray<ChartSeries> = [
			{ id: "first", label: "First reply, median", color: 1, format: { style: "unit", unit: "hour", digits: 1 },
				points: buckets.map((b) => { const m = median(now.created.filter((f) => inBucket(f.createdAt, b) && f.firstReply !== null).map((f) => f.firstReply!)); return { x: x(b), y: m === null ? null : m / 60 } }) },
			{ id: "resolution", label: "Resolution, median", color: 3, format: { style: "unit", unit: "hour", digits: 1 },
				points: buckets.map((b) => { const m = median(now.solved.filter((f) => inBucket(f.solvedAt, b)).map((f) => (Date.parse(f.solvedAt!) - Date.parse(f.createdAt)) / 60_000)); return { x: x(b), y: m === null ? null : m / 60 } }) },
		]
		const csatSeries: ReadonlyArray<ChartSeries> = [{ id: "csat", label: "Rated good", color: 3, points: buckets.map((b) => {
			const rated = now.solved.filter((f) => inBucket(f.solvedAt, b) && f.rating !== null)
			return { x: x(b), y: rated.length === 0 ? null : rated.filter((f) => f.rating === "good").length / rated.length }
		}) }]
		const backlog: ReadonlyArray<ChartSeries> = [{ id: "backlog", label: "Open at day’s end", color: 5, points: buckets.map((b) => {
			const end = Date.parse(`${b.end}T23:59:59Z`)
			return { x: x(b), y: facts.filter((f) => Date.parse(f.createdAt) <= end && (f.solvedAt === null || Date.parse(f.solvedAt) > end)).length }
		}) }]
		// the share of first replies inside the target, from each ticket's own priority being unknown here: the normal target
		const target = slas.find((p) => p.priority === "normal")?.firstReply ?? null
		const inTarget = target === null ? null : (() => {
			const answered = now.created.filter((f) => f.firstReply !== null)
			return answered.length === 0 ? null : answered.filter((f) => f.firstReply! <= target).length / answered.length
		})()
		const status = loading ? "loading" as const : "ready" as const
		const noop = { Highlighted: () => undefined, RequestedSelect: () => undefined, RequestedToggle: () => undefined, RequestedRetry: () => undefined }
		const xAxis = { kind: "time" as const, unit: step === 7 ? "week" as const : "day" as const }
		const report = () => h.div.attrs(sx(styles.sections)).children(
			h.div.attrs({ role: "group", "aria-label": "Summary", ...sx(styles.stats) }).children(
				Stat(h, { label: "Tickets in", value: loading ? null : now.created.length, loading, change: change(now.created.length, before.created.length, period), good: "neither", locale: localeOf(h, undefined) ?? "en-US",
					trend: volume[0] === undefined ? undefined : buckets.map((_, i) => volume.reduce((s, v) => s + (v.points[i]?.y ?? 0), 0)) }),
				Stat(h, { label: "First reply, median", value: now.firstReply === null ? null : now.firstReply / 60, loading, format: { style: "unit", unit: "hour", digits: 1 }, good: "down", trend: replyTimes[0]!.points.map((pt) => pt.y),
					change: change(now.firstReply, before.firstReply, period), locale: localeOf(h, undefined) ?? "en-US" }),
				Stat(h, { label: "Resolution, median", value: now.resolution === null ? null : now.resolution / 60, loading, format: { style: "unit", unit: "hour", digits: 1 }, good: "down", trend: replyTimes[1]!.points.map((pt) => pt.y),
					change: change(now.resolution, before.resolution, period), locale: localeOf(h, undefined) ?? "en-US" }),
				Stat(h, { label: "Satisfaction", value: now.csat, loading, format: { style: "percent", digits: 0 }, trend: csatSeries[0]!.points.map((pt) => pt.y),
					change: now.csat === null || before.csat === null || Math.abs(now.csat - before.csat) < 0.005 ? undefined : { value: now.csat - before.csat, period, as: "absolute" }, locale: localeOf(h, undefined) ?? "en-US" }),
			),
			h.div.attrs(sx(styles.grid)).children(
				h.section.attrs({ "aria-labelledby": "report-volume", ...sx(styles.card) }).children(
					h.h2.attrs({ id: "report-volume", ...sx(styles.cardTitle) }).children("Tickets by channel"),
					h.p.attrs(sx(styles.cardHint)).children(count(now.created.length, "ticket", "tickets", locale)),
					Chart(h, { key: `volume:${step}`, props: { type: "bar", stacked: "stacked", label: "Tickets by channel", series: volume, x: xAxis, status, height: 240, empty: "No tickets in this period.", locale: localeOf(h, undefined) ?? "en-US" }, onEmit: noop }),
				),
				h.section.attrs({ "aria-labelledby": "report-mix", ...sx(styles.card) }).children(
					h.h2.attrs({ id: "report-mix", ...sx(styles.cardTitle) }).children("Channel mix"),
					h.p.attrs(sx(styles.cardHint)).children("Where customers wrote in"),
					PieChart(h, { key: "mix", props: { label: "Channel mix", data: volume.map((s, i) => ({ id: s.id, label: s.label, color: ([1, 2, 4] as const)[i]!, value: now.created.filter((f) => f.channel === s.id).length })),
						center: "tickets", size: 200, status, empty: "No tickets in this period.", locale: localeOf(h, undefined) ?? "en-US" } }),
				),
				h.section.attrs({ "aria-labelledby": "report-times", ...sx(styles.card) }).children(
					h.h2.attrs({ id: "report-times", ...sx(styles.cardTitle) }).children("Reply and resolution times"),
					h.p.attrs(sx(styles.cardHint)).children(inTarget === null || target === null ? "Medians, in hours" : `${Math.round(inTarget * 100)}% of first replies within ${duration(target)}`),
					Chart(h, { key: `times:${step}`, props: { type: "line", label: "Reply and resolution times", series: replyTimes, x: xAxis, status, height: 240, curve: "smooth", format: { style: "unit", unit: "hour", digits: 1 }, empty: "No replies in this period.", locale: localeOf(h, undefined) ?? "en-US" }, onEmit: noop }),
				),
				h.section.attrs({ "aria-labelledby": "report-csat", ...sx(styles.card) }).children(
					h.h2.attrs({ id: "report-csat", ...sx(styles.cardTitle) }).children("Satisfaction"),
					h.p.attrs(sx(styles.cardHint)).children(now.rated === 0 ? "No ratings yet" : `From ${count(now.rated, "rating", "ratings", locale)}`),
					Chart(h, { key: `csat:${step}`, props: { type: "line", label: "Satisfaction", series: csatSeries, x: xAxis, status, height: 240, markers: true, legend: false, zero: false, format: { style: "percent", digits: 0 }, empty: "No ratings in this period.", locale: localeOf(h, undefined) ?? "en-US" }, onEmit: noop }),
				),
			),
			h.section.attrs({ "aria-labelledby": "report-backlog", ...sx(styles.card) }).children(
				h.h2.attrs({ id: "report-backlog", ...sx(styles.cardTitle) }).children("Backlog"),
				h.p.attrs(sx(styles.cardHint)).children("Tickets still open at the end of each day"),
				Chart(h, { key: `backlog:${step}`, props: { type: "area", label: "Backlog", series: backlog, x: xAxis, status, height: 220, legend: false, empty: "No tickets in this period.", locale: localeOf(h, undefined) ?? "en-US" }, onEmit: noop }),
			),
		)
		return h.div.attrs(sx(frame.page)).children(
			PageBar(h, { sidebarId: SIDEBAR, trail: [{ label: "Reports" }] }),
			h.div.attrs(sx(frame.scroll)).children(h.div.attrs(sx(styles.body)).children(
				h.div.attrs(sx(styles.head)).children(
					h.div.children(
						h.h1.attrs(sx(styles.title)).children("Support report"),
						h.p.attrs(sx(styles.sub)).children(`${formatRange(range, localeOf(h, undefined) ?? "en-US")}${step === 7 ? ", by week" : ""}`),
					),
					DateRangePicker(h, {
						key: "range",
						props: { label: "Period", hideLabel: true, value: range, today, locale: localeOf(h, undefined) ?? "en-US", max: today, presets: ["last-7", "last-30", "this-month", "last-month", "this-quarter", "last-quarter"] },
						onEmit: { RequestedChange: ({ value }) => ReportsPageMessage.PickedRange({ range: value }) },
					}),
				),
				QueryView(h, result, {
					label: "Loading the report",
					fill: true,
					loading: report,
					isEmpty: (all) => all.length === 0,
					empty: () => EmptyState(h, { heading: "h2", title: "Nothing to report yet", hint: "Reports fill in as tickets come in and get solved.", actions: [h.a.attrs({ href: HelpdeskRoute.print(HelpdeskRoute.Queue()) }).children("Go to the queue")] }),
					copy: { Unreachable: "Couldn’t load the report." },
					retry: ReportsPageMessage.ClickedRetry(),
					ready: report,
				}),
			)),
		)
	},
})

export const ReportsPage = ReportsPageNoDeps.pipe(Component.provide(Layer.mergeAll(ListFacts.layer, GetSettings.layer).pipe(Layer.provide(HelpdeskLive))))

