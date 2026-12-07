import type { Html } from "effect/ui/html"
import { Progress as KitProgress } from "effect/ui/kit"
import * as stylex from "@stylexjs/stylex"
import { type Style, sx } from "./Sx.ts"
import { color, corner, font, motion, space, weight } from "./tokens.stylex.ts"

// Progress: how far a task has got, as a bar or a ring. The kit's `Progress` gives the role, the
// value and the label wiring; these draw it. Pass `value: null` while the amount is unknown, and the
// bar slides instead of filling.
//
//   Progress(h, { label: "Uploading 3 of 5 files", value: 62 })
//   ProgressCircle(h, { label: "Storage", value: 0.8, max: 1, valueText: "8 of 10 GB" })
//
// The value always reads with the label, so a screen reader hears "Uploading 3 of 5 files, 62%".
// Keep `valueText` for a value that isn't a percentage: "8 of 10 GB", "Step 2 of 4".

// runs from the start to the end, so right to left in right-to-left text
const slide = stylex.keyframes({
	from: { transform: "translateX(-100%)" },
	to: { transform: "translateX(250%)" },
})
const slideRtl = stylex.keyframes({
	from: { transform: "translateX(100%)" },
	to: { transform: "translateX(-250%)" },
})
const breathe = stylex.keyframes({ "0%": { opacity: 1 }, "50%": { opacity: 0.4 }, "100%": { opacity: 1 } })
const spin = stylex.keyframes({ to: { transform: "rotate(360deg)" } })

const styles = stylex.create({
	root: { display: "grid", gap: space.sm, minInlineSize: 0, inlineSize: "100%" },
	head: { display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: space.lg, minInlineSize: 0 },
	label: { minInlineSize: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: font.sm, fontWeight: weight.medium, color: color.fg },
	value: { flexShrink: 0, fontSize: font.sm, color: color.muted, fontVariantNumeric: "tabular-nums" },
	track: {
		position: "relative",
		overflow: "hidden",
		blockSize: 6,
		borderRadius: corner.pill,
		backgroundColor: color.selected,
	},
	sm: { blockSize: 4 },
	lg: { blockSize: 10 },
	indicator: {
		position: "absolute",
		insetBlock: 0,
		borderRadius: "inherit",
		backgroundColor: color.accent,
	},
	// a known amount: a full-width fill slid back by what's left, so each new value eases on the GPU
	// instead of laying out a new width; it's a change of state, not motion to follow
	// the part still to go, which the fill slides out of the way of
	rest: (rest: string) => ({ transform: { default: `translateX(calc(${rest} * -1))`, ":dir(rtl)": `translateX(${rest})` } }),
	fill: {
		insetInlineStart: 0,
		inlineSize: "100%",
		transitionProperty: "transform",
		transitionDuration: motion.slow,
		transitionTimingFunction: motion.easeOut,
	},
	// unknown amount: a short bar sweeps across at a constant speed; with reduced motion the whole
	// track breathes instead, so it still reads as busy without moving
	indeterminate: {
		insetInlineStart: 0,
		inlineSize: { default: "40%", "@media (prefers-reduced-motion: reduce)": "100%" },
		animationName: { default: slide, ":dir(rtl)": slideRtl, "@media (prefers-reduced-motion: reduce)": breathe },
		animationDuration: { default: "1.2s", "@media (prefers-reduced-motion: reduce)": "2s" },
		animationTimingFunction: motion.easeInOut,
		animationIterationCount: "infinite",
	},
	accent: { backgroundColor: color.accent },
	success: { backgroundColor: color.success },
	warning: { backgroundColor: color.warning },
	danger: { backgroundColor: color.danger },
	info: { backgroundColor: color.info },
	strokeAccent: { stroke: color.accent },
	strokeSuccess: { stroke: color.success },
	strokeWarning: { stroke: color.warning },
	strokeDanger: { stroke: color.danger },
	strokeInfo: { stroke: color.info },
	hidden: { position: "absolute", inlineSize: 1, blockSize: 1, overflow: "hidden", clipPath: "inset(50%)", whiteSpace: "nowrap" },
	// the ring
	ring: { display: "inline-flex", alignItems: "center", gap: space.md, minInlineSize: 0, color: color.fg },
	ringBox: { position: "relative", display: "inline-grid", placeItems: "center", flexShrink: 0 },
	svg: { display: "block", transform: "rotate(-90deg)" },
	ringTrack: { stroke: color.selected },
	ringFill: {
		stroke: color.accent,
		transitionProperty: "stroke-dashoffset",
		transitionDuration: motion.slow,
		transitionTimingFunction: motion.easeOut,
	},
	ringSpin: {
		transformOrigin: "center",
		animationName: { default: spin, "@media (prefers-reduced-motion: reduce)": breathe },
		animationDuration: { default: "0.8s", "@media (prefers-reduced-motion: reduce)": "2s" },
		animationTimingFunction: "linear",
		animationIterationCount: "infinite",
	},
	ringValue: {
		position: "absolute",
		fontSize: font.xs,
		fontWeight: weight.semibold,
		fontVariantNumeric: "tabular-nums",
		letterSpacing: "-0.01em",
		color: color.fg,
	},
	ringValueLg: { fontSize: font.sm },
	ringText: { display: "grid", minInlineSize: 0, fontSize: font.sm },
	ringLabel: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontWeight: weight.medium },
	ringDetail: { color: color.muted, fontVariantNumeric: "tabular-nums" },
})

export type ProgressTone = "accent" | "success" | "warning" | "danger" | "info"

export interface ProgressOptions {
	/** names the bar among others in the same view; needed for more than one */
	readonly key?: string
	/** How far along, from `min` to `max`, or `null` while the amount is unknown. */
	readonly value: number | null
	/** `0` by default. */
	readonly min?: number
	/** `100` by default. */
	readonly max?: number
	/** What's in progress: "Uploading 3 of 5 files". Shown above the bar, and its name. */
	readonly label: string
	/** Hide the label but keep it as the bar's name, for a bar whose meaning is plain from where it sits. */
	readonly hideLabel?: boolean
	/** The value as words, when a percentage isn't the clearest: "8 of 10 GB". */
	readonly valueText?: string
	/** Show the value beside the label; true by default. */
	readonly showValue?: boolean
	/** The bar's thickness; `md` by default. */
	readonly size?: "sm" | "md" | "lg"
	/** Its color, by what it means; `accent` by default. Use `danger` for a quota nearly used up. */
	readonly tone?: ProgressTone
	/** StyleX styles applied after the bar's own. */
	readonly style?: Style
}

/** A labelled bar that fills toward `max`, or sweeps while the amount is unknown. */
export const Progress = <M>(h: Html.H<M>, options: ProgressOptions) =>
	KitProgress(h, {
		...(options.key === undefined ? {} : { key: options.key }),
		props: {
			value: options.value,
			...(options.min === undefined ? {} : { min: options.min }),
			...(options.max === undefined ? {} : { max: options.max }),
			...(options.valueText === undefined ? {} : { valueText: options.valueText }),
		},
		view: (progress) => {
			const showValue = options.showValue !== false && progress.status !== "indeterminate"
			const label = progress.label(h.span).attrs(sx(options.hideLabel === true ? styles.hidden : styles.label)).children(options.label)
			return progress.root(h.div).attrs(sx(styles.root, options.style)).children(
				options.hideLabel === true && !showValue
					? label
					: h.div.attrs(sx(styles.head)).children(label, showValue ? progress.value(h.span).attrs(sx(styles.value)) : null),
				progress.track(h.div).attrs(sx(styles.track, options.size !== undefined && options.size !== "md" && styles[options.size])).children(
					progress.percentage === null
						? progress.indicator(h.div).attrs(sx(styles.indicator, styles[options.tone ?? "accent"], styles.indeterminate))
						: h.div.attrs({ ...sx(styles.indicator, styles.fill, styles[options.tone ?? "accent"], styles.rest(`${100 - progress.percentage}%`)) }),
				),
			)
		},
	})

const strokes = { accent: styles.strokeAccent, success: styles.strokeSuccess, warning: styles.strokeWarning, danger: styles.strokeDanger, info: styles.strokeInfo } as const

const RINGS = {
	sm: { box: 20, stroke: 2.5 },
	md: { box: 40, stroke: 3.5 },
	lg: { box: 64, stroke: 5 },
} as const

export interface ProgressCircleOptions extends Omit<ProgressOptions, "size" | "hideLabel"> {
	/** `sm` (20px) sits in a row of text, `md` (40px) in a card, `lg` (64px) leads a panel; `md` by default. */
	readonly size?: "sm" | "md" | "lg"
	/**
	 * Show the label and the value beside the ring; true by default. Without it the label still names
	 * the ring for a screen reader.
	 */
	readonly showLabel?: boolean
}

/** A ring that fills clockwise toward `max`, or spins while the amount is unknown. */
export const ProgressCircle = <M>(h: Html.H<M>, options: ProgressCircleOptions) => {
	const size = options.size ?? "md"
	const { box, stroke } = RINGS[size]
	const r = (box - stroke) / 2
	const length = 2 * Math.PI * r
	return KitProgress(h, {
		...(options.key === undefined ? {} : { key: options.key }),
		props: {
			value: options.value,
			...(options.min === undefined ? {} : { min: options.min }),
			...(options.max === undefined ? {} : { max: options.max }),
			...(options.valueText === undefined ? {} : { valueText: options.valueText }),
		},
		view: (progress) => {
			const percentage = progress.percentage
			const unknown = percentage === null
			// an unknown amount shows a quarter of the ring, spinning
			const shown = percentage === null ? 0.25 : percentage / 100
			const inside = size !== "sm" && !unknown && options.showValue !== false
			const showLabel = options.showLabel !== false
			const circle = (fill: boolean) =>
				h.circle.attrs({
					cx: String(box / 2),
					cy: String(box / 2),
					r: String(r),
					fill: "none",
					"stroke-width": String(stroke),
					"stroke-linecap": fill ? "round" : undefined,
					"stroke-dasharray": fill ? String(length) : undefined,
					// a sliver at 0% would read as started; nothing is drawn instead
					"stroke-dashoffset": fill ? String(length * (1 - shown)) : undefined,
					opacity: fill && shown === 0 ? "0" : undefined,
					...sx(fill ? [styles.ringFill, strokes[options.tone ?? "accent"]] : styles.ringTrack),
				})
			return progress.root(h.div).attrs(sx(styles.ring, options.style)).children(
				h.span.attrs(sx(styles.ringBox)).children(
					h.svg
						.attrs({ width: String(box), height: String(box), viewBox: `0 0 ${box} ${box}`, "aria-hidden": "true", ...sx(styles.svg) })
						.children(h.g.attrs(sx(unknown && styles.ringSpin)).children(circle(false), circle(true))),
					inside && options.valueText === undefined ? progress.value(h.span).attrs(sx(styles.ringValue, size === "lg" && styles.ringValueLg)) : null,
				),
				h.span.attrs(sx(showLabel ? styles.ringText : styles.hidden)).children(
					progress.label(h.span).attrs(sx(styles.ringLabel)).children(options.label),
					showLabel && (options.valueText !== undefined || (!inside && !unknown && options.showValue !== false))
						? h.span.attrs({ "aria-hidden": "true", ...sx(styles.ringDetail) }).children(progress.valueText ?? "")
						: null,
				),
			)
		},
	})
}
