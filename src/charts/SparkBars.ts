import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { sx } from "../Sx.ts"
import type { Style } from "../Sx.ts"
import { color, corner } from "../tokens.stylex.ts"
import { series } from "./chart.stylex.ts"
import type { ChartColor, ChartFormat } from "./Data.ts"
import { slotOf } from "./Frame.ts"
import { formatValue } from "./Format.ts"
import { localeOf } from "../Locale.ts"

// SparkBars: counts per day or per week as columns the size of a word: builds a day, signups a
// week, errors an hour. Where Sparkline draws a trend, columns suit counts that start from zero
// each period. The last column, the one still filling, is drawn in full color and the rest quieter;
// `highlight` picks another. Like Sparkline it has no axes or hover; its accessible name says the
// total, the busiest period and the latest ("14 days: 212 in all, most 31, latest 18").
//
//   SparkBars(h, { label: "Deploys, last 14 days", values: [4, 9, 12, 0, 7, …] })

const size = stylex.create({
	box: (width: string, height: string, gap: string) => ({ inlineSize: width, blockSize: height, gap }),
	bar: (height: string) => ({ blockSize: height }),
})

const styles = stylex.create({
	root: {
		display: "inline-flex",
		alignItems: "flex-end",
		flexShrink: 0,
		verticalAlign: "middle",
		// columns run in time order, left to right, in every language
		direction: "ltr",
	},
	fill: { display: "flex", inlineSize: "100%" },
	bar: {
		flexGrow: 1,
		flexBasis: 0,
		minInlineSize: 1,
		minBlockSize: 1,
		borderStartStartRadius: `min(1px, ${corner.tag})`,
		borderStartEndRadius: `min(1px, ${corner.tag})`,
		backgroundColor: series.color,
		opacity: 0.4,
	},
	strong: { opacity: 1 },
	empty: { backgroundColor: color.line, opacity: 1 },
	negative: { backgroundColor: color.danger },
})

export interface SparkBarsOptions {
	/** One number per period, oldest first; null for a period with no data. */
	readonly values: ReadonlyArray<number | null>
	/** What it shows, for its accessible name: "Deploys, last 14 days". */
	readonly label: string
	readonly format?: ChartFormat | undefined
	/** Pixels, or "fill" to take its container's width. 96 by default. */
	readonly width?: number | "fill" | undefined
	/** Pixels; 24 by default. */
	readonly height?: number | undefined
	/** The column in full color; the last by default, -1 for all of them. */
	readonly highlight?: number | undefined
	readonly color?: ChartColor | undefined
	readonly locale?: string | undefined
	readonly style?: Style | undefined
}

/** Each column's height from 0 to 1 against the largest; a period with data never quite vanishes. */
export const barHeights = (values: ReadonlyArray<number | null>): ReadonlyArray<number | null> => {
	const max = Math.max(0, ...values.map((v) => (v === null || !Number.isFinite(v) ? 0 : Math.abs(v))))
	return values.map((v) => (v === null || !Number.isFinite(v) ? null : max === 0 ? 0 : Math.abs(v) / max))
}

/** Counts per period as word-sized columns, the latest in full color. */
export const SparkBars = <M>(h: Html.H<M>, options: SparkBarsOptions) => {
	const values = options.values
	const present = values.filter((v): v is number => v !== null && Number.isFinite(v))
	const width = options.width ?? 96
	const height = options.height ?? 24
	const format = options.format
	const locale = localeOf(h, options.locale)
	const lastIndex = values.findLastIndex((v) => v !== null && Number.isFinite(v))
	const at = options.highlight ?? lastIndex
	const total = present.reduce((sum, v) => sum + v, 0)
	const text = present.length === 0
		? `${options.label}: no data`
		: `${options.label}: ${formatValue(total, format, locale)} in all, most ${formatValue(Math.max(...present), format, locale)}, latest ${formatValue(values[lastIndex] ?? null, format, locale)}.`
	const heights = barHeights(values)
	// thin columns need thin gaps
	const gap = values.length > 40 ? 1 : 2
	return h.span
		.attrs({ role: "img", "aria-label": text, ...sx(slotOf(options.color, 0), styles.root, size.box(width === "fill" ? "100%" : `${width}px`, `${height}px`, `${gap}px`), width === "fill" && styles.fill, options.style) })
		.children(
			heights.map((share, i) =>
				h.span
					.key(String(i))
					.attrs(sx(styles.bar, (at === -1 || at === i) && styles.strong, (share === null || share === 0) && styles.empty, (values[i] ?? 0) < 0 && styles.negative, size.bar(share === null ? "1px" : `${(share * 100).toFixed(2)}%`)))),
		)
}
