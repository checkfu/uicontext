import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { sx } from "../../Sx.ts"
import { tint } from "../../tints.stylex.ts"
import { color, corner, font, leading, space, stroke, weight } from "../../tokens.stylex.ts"
import { PathIcon, alertIcon, checkIcon } from "../saas/Icons.ts"
import { longDate } from "./Content.ts"
import { Section, SectionHeader, sectionStyles } from "./Section.ts"

// A public status page: one line on how things are now, each part of the product with its uptime
// over the last 90 days as a bar a day, then past incidents with every update in order, and a way to
// hear about the next one. Days are ISO days in UTC; a day's bar takes the worst it saw. On a phone
// the bars show the last 30 days, so each stays wide enough to see.

export type Health = "operational" | "degraded" | "outage"

export interface StatusComponent {
	readonly name: string
	/** a line on what it covers: "Issues, comments and search" */
	readonly description?: string
	/** "99.98%" over the days, as the monitor measured it */
	readonly uptime: string
	readonly now: Health
	/** the days it wasn't operational, by ISO day; every other day was */
	readonly days: Readonly<Record<string, Exclude<Health, "operational">>>
}

export interface IncidentUpdate {
	readonly stage: "Investigating" | "Identified" | "Monitoring" | "Resolved"
	/** "14:05 UTC" */
	readonly time: string
	readonly text: string
}

export interface Incident {
	readonly id: string
	readonly title: string
	/** the ISO day it started */
	readonly date: string
	readonly impact: Exclude<Health, "operational">
	/** which components it touched */
	readonly affects: ReadonlyArray<string>
	/** newest first, as a status page lists them */
	readonly updates: ReadonlyArray<IncidentUpdate>
	/** a link to the write-up, once there is one */
	readonly postmortem?: { readonly label: string; readonly href: string }
}

export interface StatusPageOptions<M> {
	readonly title?: string
	/** the last ISO day the bars show */
	readonly today: string
	/** when the monitors last checked: "13:44 UTC" */
	readonly checked: string
	readonly components: ReadonlyArray<StatusComponent>
	readonly incidents: ReadonlyArray<Incident>
	/** an EmailCapture, to hear about the next incident */
	readonly subscribe?: View.Content<M>
	readonly locale?: string
}

const days = 90
const phoneWindow = 30

const styles = stylex.create({
	banner: {
		display: "flex",
		alignItems: "center",
		gap: space.lg,
		padding: { default: space.xl, "@container (min-width: 768px)": space.xxl },
		borderRadius: `calc(${corner.card} + 4px)`,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
	},
	bannerOk: { borderColor: tint.successEdge, backgroundColor: `color-mix(in srgb, ${color.success} 7%, ${color.panel})` },
	bannerBad: { borderColor: tint.warningEdge, backgroundColor: `color-mix(in srgb, ${color.warning} 7%, ${color.panel})` },
	bannerIcon: { display: "grid", placeItems: "center", flexShrink: 0, inlineSize: 32, blockSize: 32, borderRadius: "50%", color: color.panel },
	iconOk: { backgroundColor: color.success },
	iconBad: { backgroundColor: color.warning },
	bannerText: { display: "grid", gap: space.xxs, minInlineSize: 0 },
	bannerTitle: { margin: 0, fontSize: font.lg, fontWeight: weight.semibold },
	bannerMeta: { margin: 0, fontSize: font.sm, color: color.muted },
	list: {
		display: "grid",
		margin: 0,
		padding: 0,
		listStyle: "none",
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: `calc(${corner.card} + 4px)`,
		backgroundColor: color.panel,
		overflow: "hidden",
	},
	row: { display: "grid", gap: space.lg, padding: { default: space.xl, "@container (min-width: 768px)": space.xxl } },
	rowRule: { borderBlockStartWidth: stroke.hairline, borderBlockStartStyle: "solid", borderBlockStartColor: color.line },
	rowHead: { display: "flex", alignItems: "baseline", gap: space.lg, flexWrap: "wrap", justifyContent: "space-between" },
	name: { margin: 0, fontSize: font.lg, fontWeight: weight.semibold },
	description: { margin: 0, fontSize: font.sm, color: color.muted },
	nameBlock: { display: "grid", gap: space.xxs, minInlineSize: 0 },
	now: { display: "inline-flex", alignItems: "center", gap: space.sm, fontSize: font.sm, fontWeight: `calc(${weight.medium} + 50)`, whiteSpace: "nowrap" },
	dot: { inlineSize: 8, blockSize: 8, borderRadius: "50%", flexShrink: 0 },
	operational: { backgroundColor: color.success },
	degraded: { backgroundColor: color.warning },
	outage: { backgroundColor: color.danger },
	textOperational: { color: color.success },
	textDegraded: { color: color.warning },
	textOutage: { color: color.danger },
	bars: {
		display: "grid",
		gridAutoFlow: "column",
		gridAutoColumns: "minmax(0, 1fr)",
		gap: { default: 3, "@container (min-width: 768px)": space.xxs },
		blockSize: 32,
		margin: 0,
		padding: 0,
		listStyle: "none",
	},
	bar: { borderRadius: `calc(${corner.tag} / 3)` },
	barOk: { backgroundColor: `color-mix(in srgb, ${color.success} 70%, ${color.panel})` },
	// on a phone the oldest 60 days give way, so 30 bars share the width
	older: { display: { default: "none", "@container (min-width: 560px)": "block" } },
	scale: { display: "flex", justifyContent: "space-between", gap: space.lg, fontSize: font.xs, color: color.muted, fontVariantNumeric: "tabular-nums" },
	scaleWide: { display: { default: "none", "@container (min-width: 560px)": "inline" } },
	scaleNarrow: { display: { default: "inline", "@container (min-width: 560px)": "none" } },
	uptime: { fontWeight: `calc(${weight.medium} + 50)`, color: color.fg },
	incidents: { display: "grid", gap: space.xxl, margin: 0, padding: 0, listStyle: "none" },
	incident: {
		display: "grid",
		gap: space.lg,
		padding: { default: space.xl, "@container (min-width: 768px)": space.xxl },
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: `calc(${corner.card} + 4px)`,
		backgroundColor: color.panel,
	},
	incidentHead: { display: "grid", gap: space.xs },
	incidentTitle: { margin: 0, fontSize: font.lg, fontWeight: weight.semibold, lineHeight: leading.label, textWrap: "balance" },
	incidentMeta: { margin: 0, fontSize: font.sm, color: color.muted },
	updates: { display: "grid", gap: space.lg, margin: 0, padding: 0, listStyle: "none" },
	update: {
		display: "grid",
		gap: { default: space.xxs, "@container (min-width: 768px)": space.xl },
		gridTemplateColumns: { default: "minmax(0, 1fr)", "@container (min-width: 768px)": "11rem minmax(0, 1fr)" },
		fontSize: font.base,
		lineHeight: leading.prose,
	},
	stage: { display: "flex", gap: space.sm, alignItems: "baseline", fontWeight: weight.semibold, fontVariantNumeric: "tabular-nums" },
	time: { fontWeight: weight.regular, color: color.muted, fontSize: font.sm, whiteSpace: "nowrap" },
	updateText: { margin: 0, color: color.muted, textWrap: "pretty" },
	postmortem: { justifySelf: "start", fontSize: font.sm, fontWeight: `calc(${weight.medium} + 50)`, color: color.brand, textUnderlineOffset: 3 },
	group: { display: "grid", gap: space.xl, minInlineSize: 0 },
	column: { display: "grid", gap: { default: 40, "@container (min-width: 768px)": 56 }, maxInlineSize: "56rem", inlineSize: "100%", marginInline: "auto" },
})

const healthWords: Record<Health, string> = { operational: "Operational", degraded: "Degraded", outage: "Outage" }
const dotStyle = { operational: styles.operational, degraded: styles.degraded, outage: styles.outage } as const
const textStyle = { operational: styles.textOperational, degraded: styles.textDegraded, outage: styles.textOutage } as const

/** The ISO day `back` days before `today`. */
const dayBefore = (today: string, back: number) => new Date(Date.parse(`${today}T00:00:00Z`) - back * 86_400_000).toISOString().slice(0, 10)

const shortDate = (iso: string, locale?: string) =>
	new Intl.DateTimeFormat(locale, { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`))

const Bars = <M>(h: Html.H<M>, component: StatusComponent, today: string, locale?: string) =>
	h.ol.attrs({ "aria-label": `${component.name}, the last ${days} days`, ...sx(styles.bars) }).children(
		Array.from({ length: days }, (_, i) => {
			const day = dayBefore(today, days - 1 - i)
			const health: Health = component.days[day] ?? "operational"
			const words = `${shortDate(day, locale)}: ${health === "operational" ? "no incidents" : healthWords[health].toLowerCase()}`
			return h.li.key(day).attrs({
				title: words,
				"aria-label": words,
				...sx(styles.bar, health === "operational" ? styles.barOk : dotStyle[health], i < days - phoneWindow && styles.older),
			})
		}),
	)

export const StatusPage = <M>(h: Html.H<M>, options: StatusPageOptions<M>) => {
	const worst: Health = options.components.some((c) => c.now === "outage") ? "outage" : options.components.some((c) => c.now === "degraded") ? "degraded" : "operational"
	const ok = worst === "operational"
	return Section(h, {
		labelledBy: "status-title",
		children: h.div.attrs(sx(styles.column)).children(
			SectionHeader(h, { id: "status-title", headingLevel: 1, title: options.title ?? "System status" }),
			h.div.attrs(sx(styles.group)).children(h.div.attrs({ role: "status", ...sx(styles.banner, ok ? styles.bannerOk : styles.bannerBad) }).children(
				h.span.attrs({ "aria-hidden": "true", ...sx(styles.bannerIcon, ok ? styles.iconOk : styles.iconBad) }).children(PathIcon(h, ok ? checkIcon : alertIcon, 18)),
				h.div.attrs(sx(styles.bannerText)).children(
					h.p.attrs(sx(styles.bannerTitle)).children(ok ? "Everything is running normally" : worst === "outage" ? "Part of the product is down" : "Part of the product is slower than usual"),
					h.p.attrs(sx(styles.bannerMeta)).children(`Checked every minute. Last check ${options.checked}.`),
				),
			),
			h.ul.attrs({ "aria-label": "Components", ...sx(styles.list) }).children(
				options.components.map((component, index) =>
					h.li.key(component.name).attrs(sx(styles.row, index > 0 && styles.rowRule)).children(
						h.div.attrs(sx(styles.rowHead)).children(
							h.div.attrs(sx(styles.nameBlock)).children(
								h.h2.attrs(sx(styles.name)).children(component.name),
								component.description !== undefined && h.p.attrs(sx(styles.description)).children(component.description),
							),
							h.span.attrs(sx(styles.now, textStyle[component.now])).children(h.span.attrs({ "aria-hidden": "true", ...sx(styles.dot, dotStyle[component.now]) }), healthWords[component.now]),
						),
						Bars(h, component, options.today, options.locale),
						h.p.attrs(sx(styles.scale, sectionStyles.list)).children(
							h.span.children(h.span.attrs(sx(styles.scaleWide)).children(`${days} days ago`), h.span.attrs(sx(styles.scaleNarrow)).children(`${phoneWindow} days ago`)),
							h.span.children(h.span.attrs(sx(styles.uptime)).children(component.uptime), " uptime"),
							h.span.children("Today"),
						),
					),
				),
			)),
			h.section.attrs({ "aria-labelledby": "status-incidents", ...sx(styles.group) }).children(
				h.h2.attrs({ id: "status-incidents", ...sx(sectionStyles.heading) }).children("Past incidents"),
			options.incidents.length === 0
				? h.p.attrs(sx(sectionStyles.body)).children(`No incidents in the last ${days} days.`)
				: h.ol.attrs({ "aria-labelledby": "status-incidents", ...sx(styles.incidents) }).children(
						options.incidents.map((incident) =>
							h.li.key(incident.id).attrs({ "aria-labelledby": `incident-${incident.id}`, ...sx(styles.incident) }).children(
								h.div.attrs(sx(styles.incidentHead)).children(
									h.h3.attrs({ id: `incident-${incident.id}`, ...sx(styles.incidentTitle) }).children(incident.title),
									h.p.attrs(sx(styles.incidentMeta)).children(
										h.time.attrs({ datetime: incident.date }).children(longDate(incident.date, options.locale)),
										` · ${healthWords[incident.impact]} · ${incident.affects.join(", ")}`,
									),
								),
								h.ol.attrs(sx(styles.updates)).children(
									incident.updates.map((update) =>
										h.li.key(`${update.stage}-${update.time}`).attrs(sx(styles.update)).children(
											h.p.attrs(sx(styles.stage, sectionStyles.list)).children(update.stage, h.span.attrs(sx(styles.time)).children(update.time)),
											h.p.attrs(sx(styles.updateText)).children(update.text),
										),
									),
								),
								incident.postmortem !== undefined && h.a.attrs({ href: incident.postmortem.href, ...sx(styles.postmortem, sectionStyles.focus) }).children(incident.postmortem.label),
							),
						),
					),
			),
			options.subscribe !== undefined && h.div.attrs(sx(styles.group)).children(
				h.h2.attrs(sx(sectionStyles.heading)).children("Hear about the next incident"),
				h.p.attrs(sx(sectionStyles.body)).children("One email when it starts and one when it’s resolved."),
				options.subscribe,
			),
		),
	})
}
