import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Sparkline } from "../../../charts/Sparkline.ts"
import { formatTime } from "../../../domain/Time.ts"
import { PersonaAvatar } from "../../../Persona.ts"
import { Prose } from "../../../Prose.ts"
import { sx } from "../../../Sx.ts"
import { color, corner, density, font, leading, motion, space, stroke, tracking, weight, typography } from "../../../tokens.stylex.ts"
import { FrameIcon } from "../../../AppFrame.ts"
import { type Bot, type Metric, type Report, type ReportChart, timeZone } from "../domain/Bot.ts"
import { reportHref } from "../routes.ts"
import { fill, ink } from "./tint.ts"
import { formatNumber, pluralOf } from "../../../domain/Format.ts"
import { localeOf } from "../../../Locale.ts"

// A report, two ways. In the conversation it's a card: the title, one line, the numbers it leads
// with and a trend, with Open and Follow up. Opened, it reads like a page: numbers, a chart, then
// each section in Markdown, and its links. A follow-up quotes the report in your next message.

const fine = "@media (hover: hover) and (pointer: fine)"

const styles = stylex.create({
	card: {
		display: "flex", flexDirection: "column", gap: space.md, width: "min(100%, 30rem)", boxSizing: "border-box", padding: space.xl,
		borderRadius: corner.card, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, backgroundColor: color.panel,
		borderInlineStartWidth: 3,
	},
	cardHead: { display: "flex", alignItems: "flex-start", gap: space.md, minWidth: 0 },
	cardIcon: { display: "grid", placeItems: "center", flexShrink: 0, width: 28, height: 28, borderRadius: corner.control, backgroundColor: color.selected, color: color.muted },
	cardTitles: { display: "flex", flexDirection: "column", gap: space.xxs, minWidth: 0, flexGrow: 1 },
	cardTitle: { margin: 0, fontSize: font.base, fontFamily: typography.cardTitleFamily, fontWeight: typography.cardTitleWeight, letterSpacing: typography.cardTitleTracking, lineHeight: leading.label, overflowWrap: "anywhere" },
	cardMeta: { color: color.faint, fontSize: font.xs, fontVariantNumeric: "tabular-nums" },
	summary: { margin: 0, color: color.fg, fontSize: font.sm, lineHeight: leading.body, overflowWrap: "anywhere" },
	metrics: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(96px, 1fr))", gap: space.md, margin: 0 },
	metric: { display: "flex", flexDirection: "column", gap: space.xxs, minWidth: 0 },
	metricLabel: { margin: 0, color: color.muted, fontSize: font.xs },
	metricValue: { margin: 0, display: "flex", alignItems: "baseline", flexWrap: "wrap", columnGap: space.sm, fontSize: font.lg, fontWeight: weight.semibold, fontVariantNumeric: "tabular-nums", letterSpacing: tracking.title },
	change: { fontSize: font.xs, fontWeight: weight.medium },
	good: { color: color.success },
	bad: { color: color.danger },
	neutral: { color: color.muted },
	trend: { display: "flex", alignItems: "center", gap: space.md, color: color.muted, fontSize: font.xs },
	actions: { display: "flex", flexWrap: "wrap", gap: space.sm },
	action: {
		display: "inline-flex", alignItems: "center", gap: space.xs, minHeight: density.control, paddingInline: space.lg,
		borderRadius: corner.pill, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, backgroundColor: { default: color.panel, [fine]: { default: color.panel, ":hover": color.hover } },
		color: color.fg, fontFamily: "inherit", fontSize: font.sm, fontWeight: weight.medium, textDecoration: "none", cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, outlineOffset: stroke.focusGap,
		transitionProperty: "background-color, transform", transitionDuration: motion.fast, transitionTimingFunction: motion.easeOut,
		transform: { default: "none", ":active": `scale(${motion.press})` },
	},
	primary: { backgroundColor: { default: color.fg, [fine]: { default: color.fg, ":hover": color.fg } }, borderColor: color.fg, color: color.panel },
	// the full report
	header: { display: "flex", flexDirection: "column", gap: space.lg },
	dd: { margin: 0 },
	page: { display: "flex", flexDirection: "column", gap: space.xxl, width: "100%", maxWidth: 680, marginInline: "auto", boxSizing: "border-box" },
	byline: { display: "flex", alignItems: "center", gap: space.md, color: color.muted, fontSize: font.sm },
	lead: { margin: 0, fontSize: font.lg, lineHeight: leading.body, color: color.fg, maxInlineSize: "60ch", overflowWrap: "anywhere" },
	tiles: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(104px, 1fr))", gap: space.md, margin: 0 },
	tile: { display: "flex", flexDirection: "column", gap: space.xs, padding: space.lg, borderRadius: corner.card, backgroundColor: color.raised, minWidth: 0 },
	section: { display: "flex", flexDirection: "column", gap: space.md },
	sectionTitle: { margin: 0, fontSize: font.lg, fontWeight: weight.semibold },
	prose: { fontSize: font.prose },
	links: { display: "flex", flexDirection: "column", gap: space.xs, margin: 0, padding: 0, listStyle: "none" },
	link: { display: "inline-flex", alignItems: "center", gap: space.sm, color: color.info, fontSize: font.sm, textDecoration: { default: "none", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "underline" } }, overflowWrap: "anywhere",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, borderRadius: `calc(${corner.control} - 2px)` },
	// a bar chart: one column per point, its value above and its label below
	chart: { display: "flex", flexDirection: "column", gap: space.md, margin: 0 },
	chartLabel: { margin: 0, color: color.muted, fontSize: font.sm },
	bars: { display: "grid", gridAutoFlow: "column", gridAutoColumns: "minmax(0, 1fr)", alignItems: "end", gap: space.sm, blockSize: 168, margin: 0, padding: 0, listStyle: "none",
		borderBlockEndWidth: stroke.hairline, borderBlockEndStyle: "solid", borderBlockEndColor: color.line },
	barCol: { display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "flex-end", gap: space.xs, blockSize: "100%", minWidth: 0 },
	barValue: { color: color.muted, fontSize: font.xs, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" },
	bar: { inlineSize: "100%", maxInlineSize: 40, borderStartStartRadius: corner.tag, borderStartEndRadius: corner.tag, opacity: 0.85 },
	barLast: { opacity: 1 },
	barHeight: (height: string) => ({ blockSize: height }),
	barLabels: { display: "grid", gridAutoFlow: "column", gridAutoColumns: "minmax(0, 1fr)", gap: space.sm, margin: 0, padding: 0, listStyle: "none" },
	barLabel: { color: color.faint, fontSize: font.xs, textAlign: "center", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
})

/** "$5,240", "9 days", "2.84": a chart value in its unit. */
export const formatValue = (value: number, unit?: string, locale = "en-US") =>
	unit === "$"
		? formatNumber(value, locale, { style: "currency", currency: "USD", maximumFractionDigits: value % 1 === 0 && value >= 100 ? 0 : 2 })
		: unit === "days"
		? `${formatNumber(value, locale)} ${pluralOf(value, "en-US") === "one" ? "day" : "days"}`
		: formatNumber(value, locale, { maximumFractionDigits: 2 })

const MetricValue = <M>(h: Html.H<M>, metric: Metric) =>
	h.p.attrs(sx(styles.metricValue)).children(
		metric.value,
		metric.change !== undefined && h.span.attrs(sx(styles.change, styles[metric.tone ?? "neutral"])).children(metric.change),
	)

export const ReportCard = <M>(h: Html.H<M>, options: {
	readonly report: Report
	readonly bot: Bot
	readonly now: string
	readonly onFollowUp?: M
}) => {
	const { report, bot } = options
	const when = formatTime(report.at, { timeZone, locale: localeOf(h, undefined) ?? "en-US" }, { weekday: "short", hour: "numeric", minute: "2-digit" })
	return h.article.attrs({ "aria-label": report.title, ...sx(styles.card, ink[bot.persona.color]) }).children(
		h.div.attrs(sx(styles.cardHead)).children(
			h.span.attrs(sx(styles.cardIcon)).children(FrameIcon(h, "doc", 16)),
			h.div.attrs(sx(styles.cardTitles)).children(
				h.h3.attrs(sx(styles.cardTitle)).children(report.title),
				h.span.attrs(sx(styles.cardMeta)).children(`${bot.name} · ${when}`),
			),
		),
		h.p.attrs(sx(styles.summary)).children(report.summary),
		report.metrics.length > 0 && h.dl.attrs(sx(styles.metrics)).children(report.metrics.slice(0, 3).map((metric) =>
			h.div.key(metric.label).attrs(sx(styles.metric)).children(
				h.dt.attrs(sx(styles.metricLabel)).children(metric.label),
				h.dd.attrs(sx(styles.dd)).children(MetricValue(h, metric)),
			))),
		report.chart !== undefined && report.chart.points.length > 1 && h.div.attrs(sx(styles.trend)).children(
			Sparkline(h, { values: report.chart.points.map((p) => p.value), label: report.chart.label, width: 120, height: 28, area: true, locale: localeOf(h, undefined) ?? "en-US" }),
			report.chart.label,
		),
		h.div.attrs(sx(styles.actions)).children(
			h.a.attrs({ href: reportHref(bot.id, report.id), ...sx(styles.action, styles.primary) }).children("Open report"),
			options.onFollowUp !== undefined && h.button.attrs({ type: "button", ...sx(styles.action) }).on("click", options.onFollowUp).children(FrameIcon(h, "chat", 14), "Follow up"),
		),
	)
}

/** A bar per point, the newest in the bot's color, with its value above it. */
export const BarChart = <M>(h: Html.H<M>, chart: ReportChart, bot: Bot) => {
	const max = Math.max(...chart.points.map((p) => p.value), 0)
	const lo = Math.min(...chart.points.map((p) => p.value))
	// a floor under the shortest bar, so small differences still read
	const floor = max === 0 ? 0 : Math.max(0, lo - (max - lo) * 1.5)
	const height = (value: number) => `${max === floor ? 100 : Math.max(4, ((value - floor) / (max - floor)) * 82)}%`
	return h.figure.attrs(sx(styles.chart)).children(
		h.figcaption.attrs(sx(styles.chartLabel)).children(chart.label),
		h.ol.attrs({ "aria-label": chart.label, ...sx(styles.bars) }).children(chart.points.map((point, index) =>
			h.li.key(`${point.label}-${index}`).attrs({ "aria-label": `${point.label}: ${formatValue(point.value, chart.unit, localeOf(h, undefined) ?? "en-US")}`, ...sx(styles.barCol) }).children(
				h.span.attrs({ "aria-hidden": "true", ...sx(styles.barValue) }).children(formatValue(point.value, chart.unit, localeOf(h, undefined) ?? "en-US")),
				h.span.attrs({ "aria-hidden": "true", ...sx(styles.bar, fill[bot.persona.color], index === chart.points.length - 1 && styles.barLast, styles.barHeight(height(point.value))) }),
			))),
		h.ol.attrs({ "aria-hidden": "true", ...sx(styles.barLabels) }).children(chart.points.map((point, index) =>
			h.li.key(`${point.label}-${index}`).attrs({ title: point.label, ...sx(styles.barLabel) }).children(point.label))),
	)
}

export const ReportBody = <M>(h: Html.H<M>, options: { readonly report: Report; readonly bot: Bot; readonly onFollowUp: M }) => {
	const { report, bot } = options
	const when = formatTime(report.at, { timeZone, locale: localeOf(h, undefined) ?? "en-US" }, { weekday: "long", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })
	return h.article.attrs(sx(styles.page)).children(
		h.header.attrs(sx(styles.header)).children(
			h.div.attrs(sx(styles.byline)).children(PersonaAvatar(h, { persona: bot.persona, size: "sm" }), `${bot.name} · ${when}`),
			h.p.attrs(sx(styles.lead)).children(report.summary),
		),
		report.metrics.length > 0 && h.dl.attrs(sx(styles.tiles)).children(report.metrics.map((metric) =>
			h.div.key(metric.label).attrs(sx(styles.tile)).children(
				h.dt.attrs(sx(styles.metricLabel)).children(metric.label),
				h.dd.attrs(sx(styles.dd)).children(MetricValue(h, metric)),
			))),
		report.chart !== undefined && report.chart.points.length > 0 && BarChart(h, report.chart, bot),
		report.sections.map((section) => h.section.key(section.heading).attrs(sx(styles.section)).children(
			h.h3.attrs(sx(styles.sectionTitle)).children(section.heading),
			Prose(h, section.body, { style: styles.prose }),
		)),
		report.links.length > 0 && h.section.attrs(sx(styles.section)).children(
			h.h3.attrs(sx(styles.sectionTitle)).children("Links"),
			h.ul.attrs(sx(styles.links)).children(report.links.map((link) => h.li.key(link.href).children(
				h.a.attrs({ href: link.href, target: "_blank", rel: "noreferrer", ...sx(styles.link) }).children(FrameIcon(h, "globe", 14), link.label),
			))),
		),
		h.div.attrs(sx(styles.actions)).children(
			h.button.attrs({ type: "button", ...sx(styles.action, styles.primary) }).on("click", options.onFollowUp).children(FrameIcon(h, "chat", 14), `Follow up with ${bot.name}`),
		),
	)
}
