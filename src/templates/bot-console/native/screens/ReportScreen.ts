import * as Native from "@effect/ui-native/Native"
import { UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { formatTime } from "../../../../domain/Time.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { type Theme, themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { PageProp, pageScroll } from "../../../../native/LargeTitle.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { timeZone } from "../../domain/Bot.ts"
import { WatchBots, WatchReports } from "../../queries/WatchBots.ts"
import { ReloadBots } from "../../queries/ReloadBots.ts"
import { MarkReportRead } from "../../writes.ts"

// A report on a phone: what the bot found, its numbers, then each section. Opening it marks it read.
// The chart stays in the browser for now; its points read as a list.

/** How far a report scrolls before its title, under its byline, is under the bar: the bar's title shows from there. */
export const reportTitlePast = (t: Theme) => t.space.xl + t.type.meta.lineHeight + t.space.lg + t.type.cardTitle.lineHeight

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	content: { padding: t.space.xl, gap: t.space.lg, paddingBottom: t.space.xxl },
	meta: { ...t.type.meta, color: t.color.muted },
	title: { ...t.type.cardTitle, fontSize: t.font.xl, color: t.color.fg },
	summary: { ...t.type.body, fontSize: t.font.lg, color: t.color.fg },
	metrics: { flexDirection: "row", flexWrap: "wrap", gap: t.space.md },
	metric: { minWidth: 140, flexGrow: 1, gap: t.space.xxs, padding: t.space.md, borderRadius: t.corner.card, borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel },
	value: { ...t.type.cardTitle, fontSize: t.font.xl, color: t.color.fg, fontVariant: ["tabular-nums"] },
	good: { ...t.type.meta, color: t.color.success },
	bad: { ...t.type.meta, color: t.color.danger },
	neutral: { ...t.type.meta, color: t.color.muted },
	section: { gap: t.space.xs },
	heading: { ...t.type.meta, color: t.color.muted, fontWeight: t.weight.semibold },
	body: { ...t.type.body, color: t.color.fg },
} as const))

const ReportScreenMessage = UiSchema.TaggedEnum({ PressedRetry: {} })

export const ReportScreen = Native.component({
	name: "ReportScreen",
	props: Schema.Struct({ report: Schema.String, page: Schema.optional(PageProp) }),
	model: Schema.Struct({}),
	message: ReportScreenMessage,
	reads: { theme: themeSource },
	queries: {
		reports: { query: WatchReports, args: () => ({}) },
		bots: { query: WatchBots, args: () => ({}) },
	},
}).make({
	init: ($) => $.set({}).run(MarkReportRead.make({ report: $.props.report })),
	update: { PressedRetry: ($) => $.run(ReloadBots.make()) },
	view: (h) => {
		const s = styles(themeOf(h))
		if (!AsyncResult.isSuccess(h.queries.reports)) return h.view.style(s.screen).children(QueryView(h, h.queries.reports, { label: "Loading reports", fill: true, retry: ReportScreenMessage.PressedRetry(), ready: () => null }))
		const report = AsyncResult.getOrElse(h.queries.reports, () => []).find((r) => r.id === h.props.report)
		if (report === undefined) return h.view.style(s.screen).children(EmptyState(h, { title: "This report is gone", hint: "It may have been deleted with its bot." }))
		const bot = AsyncResult.getOrElse(h.queries.bots, () => []).find((b) => b.id === report.bot)
		return h.scroll.style(s.screen).contentContainerStyle(s.content).pipe(pageScroll(h, h.props.page)).children(
			h.text.style(s.meta).children(`${bot?.name ?? "Bot"} · ${formatTime(report.at, { timeZone, locale: "en-US" })}`),
			h.text.style(s.title).prop("role", "heading").children(report.title),
			h.text.style(s.summary).prop("selectable", true).children(report.summary),
			report.metrics.length > 0 && h.view.style(s.metrics).children(report.metrics.map((m) =>
				h.view.key(m.label).style(s.metric).prop("accessible", true).prop("accessibilityLabel", [m.label, m.value, m.change].filter((x) => x !== undefined).join(", ")).children(
					h.text.style(s.neutral).children(m.label),
					h.text.style(s.value).children(m.value),
					m.change !== undefined && h.text.style(s[m.tone ?? "neutral"]).children(m.change),
				))),
			report.chart !== undefined && h.view.style(s.section).children(
				h.text.style(s.heading).prop("role", "heading").children(report.chart.label),
				...report.chart.points.map((p) => h.text.key(p.label).style(s.body).children(`${p.label}: ${report.chart?.unit === "$" ? "$" : ""}${p.value}${report.chart?.unit !== undefined && report.chart.unit !== "$" ? ` ${report.chart.unit}` : ""}`)),
			),
			...report.sections.map((section) => h.view.key(section.heading).style(s.section).children(
				h.text.style(s.heading).prop("role", "heading").children(section.heading),
				h.text.style(s.body).prop("selectable", true).children(section.body),
			)),
		)
	},
})
