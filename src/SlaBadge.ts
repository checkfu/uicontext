import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { type SlaClock, slaLeft, slaSpan, slaStage, type SlaStage } from "./domain/Sla.ts"
import { labels } from "./Locale.ts"
import { slaLabels } from "./locale/en/sla.ts"
import { sx } from "./Sx.ts"
import { color, corner, font, space, stroke, weight } from "./tokens.stylex.ts"

// SlaBadge: a service-level clock as a pill: how long is left ("3h 05m"), gray with room, yellow past
// half, orange near the end, red once breached ("−12m"); green "Met" or red "Missed" once the work is
// done. Its sentence ("Due in 3h 05m") is what a screen reader hears, and the tooltip.
//
//   SlaBadge(h, { clock: { start, due }, now })
//   SlaBadge(h, { clock: { start, due, metAt }, now, long: true })

const { t } = labels(slaLabels)

const styles = stylex.create({
	badge: {
		display: "inline-flex", alignItems: "center", gap: space.xs, blockSize: 22, paddingInline: space.sm, borderRadius: corner.pill,
		fontSize: font.xs, fontWeight: weight.medium, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap",
		borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, color: color.muted, backgroundColor: color.panel,
	},
	medium: { color: color.caution, borderColor: `color-mix(in srgb, ${color.caution} 35%, transparent)` },
	high: { color: color.warning, borderColor: `color-mix(in srgb, ${color.warning} 35%, transparent)`, backgroundColor: `color-mix(in srgb, ${color.warning} 8%, transparent)` },
	breached: { color: color.danger, borderColor: `color-mix(in srgb, ${color.danger} 40%, transparent)`, backgroundColor: `color-mix(in srgb, ${color.danger} 9%, transparent)` },
	met: { color: color.success, borderColor: `color-mix(in srgb, ${color.success} 35%, transparent)` },
	icon: { flexShrink: 0 },
})

/** The clock in words: "Due in 3h 05m", "Overdue by 12m", "Met with 2h to spare", "Missed by 1d 2h". */
export const slaSentence = <M>(h: Html.H<M>, clock: SlaClock, now: string, stage: SlaStage = slaStage(clock, now)) => {
	const time = slaSpan(slaLeft(clock, now))
	switch (stage) {
		case "met": return t(h, "sla.metEarly", { time })
		case "missed": return t(h, "sla.missedBy", { time })
		case "breached": return t(h, "sla.overdueBy", { time })
		default: return t(h, "sla.dueIn", { time })
	}
}

/** The badge's own text: the time left, "−12m" once breached, "Met" or "Missed". */
export const slaShort = <M>(h: Html.H<M>, clock: SlaClock, now: string, stage: SlaStage = slaStage(clock, now)) =>
	stage === "met" ? t(h, "sla.met") : stage === "missed" ? t(h, "sla.missed") : `${stage === "breached" ? "−" : ""}${slaSpan(slaLeft(clock, now))}`

export interface SlaBadgeOptions {
	readonly clock: SlaClock
	/** ISO time to measure from; the caller's clock ticks it */
	readonly now: string
	/** the whole sentence instead of the time alone */
	readonly long?: boolean
}

export const SlaBadge = <M>(h: Html.H<M>, { clock, now, long }: SlaBadgeOptions) => {
	const stage = slaStage(clock, now)
	const sentence = slaSentence(h, clock, now, stage)
	return h.span.attrs({ role: "img", "aria-label": `${t(h, "sla.sla")}: ${sentence}`, title: sentence, "data-sla": stage,
		...sx(styles.badge, stage === "medium" && styles.medium, stage === "high" && styles.high, (stage === "breached" || stage === "missed") && styles.breached, stage === "met" && styles.met) }).children(
		h.svg.attrs({ width: "12", height: "12", viewBox: "0 0 24 24", fill: "none", "aria-hidden": "true", ...sx(styles.icon) })
			.children(h.path.attrs({ d: "M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM12 6v6l4 2", stroke: "currentColor", "stroke-width": "2.2", "stroke-linecap": "round", "stroke-linejoin": "round" })),
		long === true ? sentence : slaShort(h, clock, now, stage),
	)
}
