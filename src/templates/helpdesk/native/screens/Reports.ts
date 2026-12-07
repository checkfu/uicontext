import * as Native from "@effect/ui-native/Native"
import { UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { addDays, formatRange } from "../../../../dates/DateMath.ts"
import { localeRead } from "../../../../locale/labels.ts"
import { Button } from "../../../../native/Button.ts"
import { Callout } from "../../../../native/Callout.ts"
import { Chart } from "../../../../native/Chart.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { layoutOf, layoutSource, pageWidth } from "../../../../native/Layout.ts"
import { PieChart } from "../../../../native/PieChart.ts"
import { SegmentedControl } from "../../../../native/SegmentedControl.ts"
import { Skeleton } from "../../../../native/Skeleton.ts"
import { StatTile } from "../../../../native/StatTile.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { TileRow } from "../../../../native/TileRow.ts"
import { count, duration, localDate } from "../../components/format.ts"
import { changeOf, hours, reportOf } from "../../components/report.ts"
import type { SlaPolicy } from "../../domain/Helpdesk.ts"
import { GetSettings } from "../../queries/GetSettings.ts"
import { ListFacts } from "../../queries/ListFacts.ts"
import { ReloadDesk } from "../../queries/ReloadDesk.ts"

// The support report on a phone: the same numbers and charts as the browser's, one card under the
// next. A phone picks the last week, month or quarter; the browser picks any dates.

const Period = Schema.Literals(["7", "30", "90"])
type Period = typeof Period.Type
const periods: ReadonlyArray<{ readonly value: Period; readonly label: string }> = [
	{ value: "7", label: "7 days" },
	{ value: "30", label: "30 days" },
	{ value: "90", label: "90 days" },
]

const ReportsMessage = UiSchema.TaggedEnum({ PickedPeriod: { period: Schema.String }, PressedRetry: {} })
type ReportsMessage = typeof ReportsMessage.Type

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	scroll: { flex: 1 },
	content: { padding: t.space.lg, gap: t.space.lg, paddingBottom: t.space.xxl, width: "100%", maxWidth: t.density.prose, alignSelf: "center" },
	sub: { ...t.type.meta, color: t.color.muted },
	card: { gap: t.space.md, padding: t.space.lg, borderRadius: t.corner.card, borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel },
	cardHead: { gap: 2 },
	title: { ...t.type.cardTitle, color: t.color.fg },
	hint: { ...t.type.meta, color: t.color.muted },
	pie: { alignItems: "center" },
} as const))

export const Reports = Native.component({
	name: "HelpdeskReports",
	props: Schema.Struct({ now: Schema.String }),
	model: Schema.Struct({ period: Period }),
	message: ReportsMessage,
	reads: { theme: themeSource, layout: layoutSource },
	queries: { facts: { query: ListFacts, args: () => ({}) }, settings: { query: GetSettings, args: () => ({}) } },
}).make({
	init: () => ({ period: "30" }),
	update: {
		PickedPeriod: ($, { period }) => $.evolve({ period: Schema.is(Period)(period) ? period : "30" }),
		PressedRetry: ($) => $.run(ReloadDesk.make()),
	},
	view: (h, model) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const locale = localeRead(h)?.locale ?? "en-US"
		const today = localDate(h.props.now)
		const range = { start: addDays(today, 1 - Number(model.period)), end: today }
		const result = h.queries.facts
		const picker = SegmentedControl(h, {
			label: "Period",
			fullWidth: true,
			value: model.period,
			options: periods,
			onChange: (period) => ReportsMessage.PickedPeriod({ period }),
		})
		const page = (children: ReadonlyArray<Native.NoTextInput<ReportsMessage, unknown> | null>) =>
			h.view.style(s.screen).children(h.scroll.style(s.scroll).contentContainerStyle(s.content).prop("testID", "reports").children(picker, ...children))
		if (AsyncResult.isFailure(result)) {
			return page([Callout(h, { tone: "danger", title: "Couldn't load the report." }, Button(h, { label: "Try again", onPress: ReportsMessage.PressedRetry() }))])
		}
		if (!AsyncResult.isSuccess(result)) {
			return page([h.view.key("loading").style({ gap: theme.space.lg }).prop("role", "progressbar").prop("accessibilityLabel", "Loading the report").children(
				...[0, 1, 2].map((i) => h.view.key(`s${i}`).children(Skeleton(h, { shape: "rect", height: i === 0 ? 120 : 240 }))),
			)])
		}
		if (result.value.length === 0) {
			return page([EmptyState(h, { title: "Nothing to report yet", hint: "Reports fill in as tickets come in and get solved." })])
		}
		const slas: ReadonlyArray<SlaPolicy> = AsyncResult.isSuccess(h.queries.settings) ? h.queries.settings.value.slas : []
		const r = reportOf(result.value, range, slas)
		const width = Math.min(pageWidth(layoutOf(h), theme.density.sidebar), theme.density.prose) - theme.space.lg * 2
		const chartWidth = width - theme.space.lg * 2 - 2
		const card = (key: string, title: string, hint: string, body: Native.NoTextInput<ReportsMessage, unknown>) =>
			h.view.key(key).style(s.card).children(
				h.view.style(s.cardHead).children(
					h.text.style(s.title).prop("role", "heading").children(title),
					h.text.style(s.hint).children(hint),
				),
				body,
			)
		const { now, before } = r
		return page([
			h.text.key("sub").style(s.sub).children(`${formatRange(range, locale)}${r.step === 7 ? ", by week" : ""}`),
			h.view.key("stats").children(TileRow(h, { label: "Summary", width, tiles: [
				StatTile(h, { label: "Tickets in", value: now.created.length, change: changeOf(now.created.length, before.created.length), good: "neither", trend: r.intake, locale }),
				StatTile(h, { label: "First reply", value: now.firstReply === null ? null : now.firstReply / 60, format: hours, good: "down",
					change: changeOf(now.firstReply, before.firstReply), trend: r.replyTimes[0]!.points.map((p) => p.y), locale }),
				StatTile(h, { label: "Resolution", value: now.resolution === null ? null : now.resolution / 60, format: hours, good: "down",
					change: changeOf(now.resolution, before.resolution), trend: r.replyTimes[1]!.points.map((p) => p.y), locale }),
				// satisfaction is already a share, so its change reads in points
				StatTile(h, { label: "Satisfaction", value: now.csat, format: { style: "percent", digits: 0 }, changeFormat: { style: "percent", digits: 0 },
					change: now.csat === null || before.csat === null || Math.abs(now.csat - before.csat) < 0.005 ? undefined : now.csat - before.csat, trend: r.csat[0]!.points.map((p) => p.y), locale }),
			] })),
			card("volume", "Tickets by channel", count(now.created.length, "ticket", "tickets", locale),
				Chart(h, { type: "bar", stacked: "stacked", label: "Tickets by channel", series: r.volume, x: r.x, width: chartWidth, height: 200, empty: "No tickets in this period.", locale })),
			card("mix", "Channel mix", "Where customers wrote in", h.view.style(s.pie).children(
				PieChart(h, { label: "Channel mix", data: r.mix, center: "tickets", size: Math.min(200, chartWidth), empty: "No tickets in this period.", locale }),
			)),
			card("times", "Reply and resolution times", r.inTarget === null || r.target === null ? "Medians, in hours" : `${Math.round(r.inTarget * 100)}% of first replies within ${duration(r.target)}`,
				Chart(h, { type: "line", label: "Reply and resolution times", series: r.replyTimes, x: r.x, width: chartWidth, height: 200, curve: "smooth", format: hours, empty: "No replies in this period.", locale })),
			card("csat", "Satisfaction", now.rated === 0 ? "No ratings yet" : `From ${count(now.rated, "rating", "ratings", locale)}`,
				Chart(h, { type: "line", label: "Satisfaction", series: r.csat, x: r.x, width: chartWidth, height: 180, markers: true, legend: false, zero: false, format: { style: "percent", digits: 0 }, empty: "No ratings in this period.", locale })),
			card("backlog", "Backlog", "Tickets still open at the end of each day",
				Chart(h, { type: "area", label: "Backlog", series: r.backlog, x: r.x, width: chartWidth, height: 180, legend: false, empty: "No tickets in this period.", locale })),
		])
	},
})
