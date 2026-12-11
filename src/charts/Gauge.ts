import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { sx } from "../Sx.ts"
import type { Style } from "../Sx.ts"
import { color, font, motion, space, tracking, weight, family } from "../tokens.stylex.ts"
import { chart } from "./chart.stylex.ts"
import type { ChartFormat } from "./Data.ts"
import { formatShort, formatValue } from "./Format.ts"
import { round } from "./Scale.ts"
import { localeOf } from "../Locale.ts"
import { EnterNew } from "../EnterNew.ts"

// K-GAUGE: one reading on a half dial between a floor and a ceiling, with the stretches that mean
// something marked on the track: a latency budget, an SLO's error rate, a CSAT score, a CPU's load.
// The arc fills to the value in the color of the band it's in, and a tick marks the target. It's a
// meter to assistive tech, read in words: "182 ms of 0 to 400 ms, OK".
//
//   Gauge(h, { label: "p95 latency", value: 182, min: 0, max: 400, format: ms,
//     bands: [{ upTo: 200, tone: "good", label: "OK" }, { upTo: 300, tone: "warning", label: "Slow" }, { upTo: 400, tone: "danger", label: "Too slow" }] })

export type GaugeTone = "good" | "warning" | "danger" | "neutral"

export interface GaugeBand {
	/** where the band ends; it starts where the one before ended, or at `min` */
	readonly upTo: number
	readonly tone: GaugeTone
	/** what being in it means: "OK", "Slow" */
	readonly label: string
}

const sweep = stylex.keyframes({ from: { strokeDashoffset: 100 } })

const styles = stylex.create({
	root: { display: "inline-grid", justifyItems: "center", gap: space.xs, margin: 0, minInlineSize: 0, fontFamily: family.sans, color: color.fg },
	size: (size: string) => ({ inlineSize: size }),
	svg: { display: "block", inlineSize: "100%", blockSize: "auto", overflow: "visible" },
	track: { fill: "none", stroke: chart.grid, strokeLinecap: "round" },
	band: { fill: "none", strokeOpacity: 0.28 },
	value: {
		fill: "none",
		strokeLinecap: "round",
		animationName: { default: sweep, "@media (prefers-reduced-motion: reduce)": "none" },
		animationDuration: motion.slow,
		animationTimingFunction: motion.easeOut,
	},
	good: { stroke: color.success },
	warning: { stroke: color.warning },
	danger: { stroke: color.danger },
	neutral: { stroke: chart.s1 },
	target: { stroke: color.fg, strokeWidth: 2, strokeLinecap: "round" },
	ends: { fill: color.muted, fontSize: 5.5, fontFamily: family.sans, fontVariantNumeric: "tabular-nums" },
	reading: { display: "grid", justifyItems: "center", gap: space.xxs },
	number: { fill: color.fg, fontSize: font.sm, fontWeight: weight.semibold, letterSpacing: tracking.display, fontVariantNumeric: "tabular-nums", fontFamily: family.sans },
	label: { fontSize: font.sm, color: color.muted, textAlign: "center" },
	verdict: { fontSize: font.xs, fontWeight: weight.semibold },
	goodText: { color: color.success },
	warningText: { color: color.warning },
	dangerText: { color: color.danger },
	neutralText: { color: color.muted },
})

const toneStroke = { good: styles.good, warning: styles.warning, danger: styles.danger, neutral: styles.neutral } as const
const toneText = { good: styles.goodText, warning: styles.warningText, danger: styles.dangerText, neutral: styles.neutralText } as const

// the dial: a half circle from the left end (0) to the right end (1), centered at (50, 50), radius 40
const R = 40
const pointAt = (t: number, r = R) => {
	const angle = Math.PI * (1 - t)
	return [round(50 + r * Math.cos(angle)), round(50 - r * Math.sin(angle))] as const
}
const arc = (from: number, to: number) => {
	const [x0, y0] = pointAt(from)
	const [x1, y1] = pointAt(to)
	return `M ${x0} ${y0} A ${R} ${R} 0 0 1 ${x1} ${y1}`
}

/** Where `value` sits between `min` and `max`, from 0 to 1. */
export const gaugeShare = (value: number, min: number, max: number) => (max <= min ? 0 : Math.max(0, Math.min(1, (value - min) / (max - min))))

/** The band `value` falls in, or undefined without bands. Past the last band, the last one. */
export const bandOf = (bands: ReadonlyArray<GaugeBand>, value: number): GaugeBand | undefined => bands.find((b) => value <= b.upTo) ?? bands.at(-1)

export interface GaugeOptions {
	/** what's measured: "p95 latency" */
	readonly label: string
	readonly value: number
	readonly min?: number | undefined
	readonly max: number
	readonly format?: ChartFormat | undefined
	/** stretches of the track that mean something, low to high */
	readonly bands?: ReadonlyArray<GaugeBand> | undefined
	/** a goal, marked with a tick on the track */
	readonly target?: number | undefined
	/** pixels wide; 200 by default */
	readonly size?: number | undefined
	readonly locale?: string | undefined
	readonly style?: Style | undefined
}

/** One reading on a half dial, with the bands that say whether it's fine. */
export const Gauge = <M>(h: Html.H<M>, options: GaugeOptions) => {
	const min = options.min ?? 0
	const bands = options.bands ?? []
	const share = gaugeShare(options.value, min, options.max)
	const band = bandOf(bands, options.value)
	const tone = band?.tone ?? "neutral"
	const read = (v: number) => formatValue(v, options.format, localeOf(h, options.locale))
	const valueText = `${read(options.value)} of ${read(min)} to ${read(options.max)}${band === undefined ? "" : `, ${band.label}`}${options.target === undefined ? "" : `; target ${read(options.target)}`}`
	const [tx0, ty0] = options.target === undefined ? [0, 0] : pointAt(gaugeShare(options.target, min, options.max), R - 8)
	const [tx1, ty1] = options.target === undefined ? [0, 0] : pointAt(gaugeShare(options.target, min, options.max), R + 8)
	let from = 0
	return h.figure.attrs({
		role: "meter",
		"aria-label": options.label,
		"aria-valuemin": String(min),
		"aria-valuemax": String(options.max),
		"aria-valuenow": String(Math.max(min, Math.min(options.max, options.value))),
		"aria-valuetext": valueText,
		...sx(styles.root, styles.size(`${options.size ?? 200}px`), options.style),
	}).children(
		h.svg.attrs({ viewBox: "0 0 100 62", "aria-hidden": "true", direction: "ltr", ...sx(styles.svg) }).onMount(EnterNew({ key: "" })).children(
			h.path.attrs({ d: arc(0, 1), "stroke-width": "10", ...sx(styles.track) }),
			...bands.map((b, i) => {
				const to = gaugeShare(b.upTo, min, options.max)
				const path = to > from ? h.path.key(`b${i}`).attrs({ d: arc(from, to), "stroke-width": "10", ...sx(styles.band, toneStroke[b.tone]) }) : null
				from = to
				return path
			}),
			share > 0 && h.path.attrs({
				d: arc(0, share),
				"stroke-width": "10",
				pathLength: "100",
				"stroke-dasharray": "100 100",
				...sx(styles.value, toneStroke[tone]),
			}),
			options.target !== undefined && h.line.attrs({ x1: String(tx0), y1: String(ty0), x2: String(tx1), y2: String(ty1), ...sx(styles.target) }),
			h.svgText.attrs({ x: "10", y: "60", "text-anchor": "middle", ...sx(styles.ends) }).children(formatShort(min, options.format, localeOf(h, options.locale))),
			h.svgText.attrs({ x: "90", y: "60", "text-anchor": "middle", ...sx(styles.ends) }).children(formatShort(options.max, options.format, localeOf(h, options.locale))),
			h.svgText.attrs({ x: "50", y: "48", "text-anchor": "middle", ...sx(styles.number) }).children(formatShort(options.value, options.format, localeOf(h, options.locale))),
		),
		h.figcaption.attrs({ "aria-hidden": "true", ...sx(styles.reading) }).children(
			band !== undefined && h.span.attrs(sx(styles.verdict, toneText[tone])).children(band.label),
			h.span.attrs(sx(styles.label)).children(options.label),
		),
	)
}
