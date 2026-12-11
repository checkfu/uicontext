import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { sx } from "../Sx.ts"
import type { Style } from "../Sx.ts"
import { color, font, leading, motion, space, tracking, weight, family } from "../tokens.stylex.ts"
import { chart, series } from "./chart.stylex.ts"
import type { ChartColor, ChartFormat } from "./Data.ts"
import { formatShort, formatValue } from "./Format.ts"
import { frameStyles, slotOf } from "./Frame.ts"
import { round } from "./Scale.ts"
import { localeOf } from "../Locale.ts"
import { EnterNew } from "../EnterNew.ts"

// Progress Ring: progress toward a goal as a ring. `ProgressRing` is one, with its share in the middle;
// `RadialChart` nests several, each named beside the rings with its value, so nothing hides behind a
// hover. Both are meters to assistive tech: a value of a maximum, read in words.

export interface RingDatum {
	readonly id: string
	readonly label: string
	readonly value: number
	readonly max: number
	readonly color?: ChartColor | undefined
}

const grow = stylex.keyframes({ from: { strokeDasharray: "0 400" } })

const styles = stylex.create({
	ring: { position: "relative", display: "inline-grid", flexShrink: 0, aspectRatio: "1" },
	size: (size: string) => ({ inlineSize: size }),
	svg: { display: "block", inlineSize: "100%", blockSize: "100%", transform: "rotate(-90deg)" },
	track: { fill: "none", stroke: chart.grid },
	bar: {
		fill: "none",
		stroke: series.color,
		strokeLinecap: "round",
		animationName: { default: grow, "@media (prefers-reduced-motion: reduce)": "none" },
		animationDuration: motion.slow,
		animationTimingFunction: motion.easeOut,
	},
	over: { stroke: color.warning },
	center: { position: "absolute", inset: "14%", display: "grid", gridTemplateColumns: "minmax(0, 1fr)", alignContent: "center", justifyItems: "center", textAlign: "center", pointerEvents: "none" },
	value: { fontWeight: weight.semibold, letterSpacing: tracking.display, lineHeight: leading.title, color: color.fg },
	valueSize: (size: string) => ({ fontSize: size }),
	caption: { fontSize: font.xs, color: color.muted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	group: {
		containerType: "inline-size",
		inlineSize: "100%",
		margin: 0,
		display: "flex",
		flexWrap: "wrap",
		alignItems: "center",
		gap: space.xl,
		minWidth: 0,
		fontFamily: family.sans,
		color: color.fg,
	},
	list: { display: "grid", gap: space.sm, margin: 0, padding: 0, listStyle: "none", minWidth: 0, flexGrow: 1, flexBasis: 160, maxInlineSize: "24rem" },
	item: { display: "grid", gridTemplateColumns: "10px minmax(0, 1fr) auto", alignItems: "center", columnGap: space.sm, fontSize: font.sm },
	name: { minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	figures: { color: color.muted, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" },
	strong: { color: color.fg, fontWeight: weight.semibold },
})

const share = (value: number, max: number) => (max <= 0 ? 0 : value / max)

const ringPath = (r: number) => `M 50 ${50 - r} A ${r} ${r} 0 1 1 49.999 ${50 - r}`

const Ring = <M>(h: Html.H<M>, key: string, r: number, width: number, datum: RingDatum, index: number) => {
	const length = 2 * Math.PI * r
	const fraction = Math.max(0, Math.min(1, share(datum.value, datum.max)))
	const over = datum.value > datum.max
	return h.g.key(key).attrs(sx(slotOf(datum.color, index))).children(
		h.path.attrs({ d: ringPath(r), "stroke-width": String(width), ...sx(styles.track) }),
		fraction > 0 && h.path.attrs({
			d: ringPath(r),
			"stroke-width": String(width),
			"stroke-dasharray": `${round(length * fraction)} ${round(length)}`,
			...sx(styles.bar, over && styles.over),
		}),
	)
}

/** How a meter reads in words: "72 of 100 seats, 72%". */
const meterText = (datum: RingDatum, format: ChartFormat | undefined, locale: string | undefined) =>
	`${formatValue(datum.value, format, locale)} of ${formatValue(datum.max, format, locale)}, ${formatValue(share(datum.value, datum.max), { style: "percent", digits: 0 }, locale)}`

/** One ring toward a goal, its share in the middle. Over the goal, the ring fills and turns the warning color. */
export const ProgressRing = <M>(h: Html.H<M>, options: {
	readonly label: string
	readonly value: number
	readonly max: number
	readonly format?: ChartFormat | undefined
	/** under the share in the middle: "of seats" */
	readonly caption?: string | undefined
	/** pixels; 96 by default */
	readonly size?: number | undefined
	readonly color?: ChartColor | undefined
	readonly locale?: string | undefined
	readonly style?: Style | undefined
}) => {
	const size = options.size ?? 96
	const datum: RingDatum = { id: "ring", label: options.label, value: options.value, max: options.max, color: options.color }
	const width = size < 64 ? 12 : 9
	return h.div.attrs({
		role: "meter",
		"aria-label": options.label,
		"aria-valuemin": "0",
		"aria-valuemax": String(options.max),
		"aria-valuenow": String(Math.min(options.value, options.max)),
		"aria-valuetext": meterText(datum, options.format, localeOf(h, options.locale)),
		...sx(styles.ring, styles.size(`${size}px`), options.style),
	}).children(
		h.svg.attrs({ viewBox: "0 0 100 100", "aria-hidden": "true", ...sx(styles.svg) }).onMount(EnterNew({ key: "" })).children(Ring(h, "ring", 50 - width / 2 - 1, width, datum, 0)),
		h.div.attrs({ "aria-hidden": "true", ...sx(styles.center) }).children(
			h.span.attrs(sx(styles.value, styles.valueSize(`${Math.max(12, Math.round(size * 0.22))}px`))).children(formatValue(share(options.value, options.max), { style: "percent", digits: 0 }, localeOf(h, options.locale))),
			size >= 80 && options.caption !== undefined && h.span.attrs(sx(styles.caption)).children(options.caption),
		),
	)
}

/** Several goals as nested rings, each named with its value beside them. */
export const RadialChart = <M>(h: Html.H<M>, options: {
	readonly label: string
	readonly rings: ReadonlyArray<RingDatum>
	readonly format?: ChartFormat | undefined
	/** pixels; 140 by default */
	readonly size?: number | undefined
	readonly locale?: string | undefined
	readonly style?: Style | undefined
}) => {
	const size = options.size ?? 140
	const rings = options.rings.slice(0, 5)
	const width = Math.min(10, 34 / Math.max(1, rings.length))
	const gap = width * 0.45
	return h.figure.attrs({ "aria-label": options.label, ...sx(styles.group, options.style) }).children(
		h.div.attrs({ "aria-hidden": "true", ...sx(styles.ring, styles.size(`${size}px`)) }).children(
			h.svg.attrs({ viewBox: "0 0 100 100", ...sx(styles.svg) }).onMount(EnterNew({ key: "" })).children(
				...rings.map((ring, i) => Ring(h, ring.id, 50 - width / 2 - 1 - i * (width + gap), width, ring, i)),
			),
		),
		// a set of meters, not a list: a list may hold only list items
		h.div.attrs(sx(styles.list)).children(
			...rings.map((ring, i) =>
				h.div.key(ring.id).attrs({
					role: "meter",
					"aria-label": ring.label,
					"aria-valuemin": "0",
					"aria-valuemax": String(ring.max),
					"aria-valuenow": String(Math.min(ring.value, ring.max)),
					"aria-valuetext": meterText(ring, options.format, localeOf(h, options.locale)),
					...sx(styles.item),
				}).children(
					h.span.attrs({ "aria-hidden": "true", ...sx(slotOf(ring.color, i), frameStyles.swatch) }),
					h.span.attrs(sx(styles.name)).children(ring.label),
					h.span.attrs(sx(styles.figures)).children(
						h.span.attrs(sx(styles.strong)).children(formatShort(ring.value, options.format, localeOf(h, options.locale))),
						` / ${formatShort(ring.max, options.format, localeOf(h, options.locale))}`,
					),
				),
			),
		),
	)
}
