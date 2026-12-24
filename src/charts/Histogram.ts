import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Slider } from "../Slider.ts"
import { sx } from "../Sx.ts"
import { color, corner, density, font, leading, motion, space, stroke, weight } from "../tokens.stylex.ts"
import { chart, series } from "./chart.stylex.ts"
import { ChartColor, ChartFormat } from "./Data.ts"
import { formatShort, formatValue } from "./Format.ts"
import { Announce, DataTable, frameStyles, keyHelp, navigationKeys, slotOf, stepFor } from "./Frame.ts"
import { labels, localeOf, localeSource } from "../Locale.ts"
import { histogramLabels } from "../locale/en/histogram.ts"

const { t, tParts } = labels(histogramLabels)

// Histogram: how a set of numbers is spread: response times, order sizes, prices, ages. The values
// fall into even bins on a round step, each a bar as tall as how many landed there, with lines for
// the median or a target. Point at or arrow through the bars to read each bin. With `range`, a slider
// under the bars picks a span, the bars outside it fade and the count in it shows: the price filter
// in a shop, the latency window in a trace search. `compare` draws a second spread over the first,
// last week against this one.
//
//   Histogram(h, { props: { label: "Response time", values: model.latencies,
//     format: { style: "unit", unit: "millisecond" }, markers: [{ value: p95, label: "p95" }] } })
//
// `histogramBins` and `quantile` work alone, for a summary or a server.

export const HistogramMarker = /* @__PURE__ */ Schema.Struct({ value: Schema.Number, label: Schema.String })
export type HistogramMarker = typeof HistogramMarker.Type

export interface HistogramBin {
	/** from, inclusive */
	readonly x0: number
	/** to, exclusive but for the last bin */
	readonly x1: number
	readonly count: number
}

// 1, 2, 2.5 or 5 times a power of ten: a step people read without arithmetic
const niceStep = (raw: number) => {
	if (!(raw > 0) || !Number.isFinite(raw)) return 1
	const power = 10 ** Math.floor(Math.log10(raw))
	const f = raw / power
	return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * power
}

/**
 * Even bins on a round step over `domain` (the values' own by default), about `bins` of them: Sturges'
 * count by default, 5 to 40. Values outside the domain are left out.
 */
export const histogramBins = (values: ReadonlyArray<number>, options: { readonly bins?: number | undefined; readonly domain?: readonly [number, number] | undefined } = {}): ReadonlyArray<HistogramBin> => {
	const finite = values.filter((v) => Number.isFinite(v))
	if (finite.length === 0 && options.domain === undefined) return []
	const lo = options.domain?.[0] ?? Math.min(...finite)
	const hi = options.domain?.[1] ?? Math.max(...finite)
	const want = Math.max(1, Math.round(options.bins ?? Math.min(40, Math.max(5, Math.ceil(Math.log2(Math.max(1, finite.length)) + 1)))))
	const step = niceStep((hi - lo) / want || 1)
	// a set domain is kept as given; the values' own is widened to the step
	const start = options.domain === undefined ? Math.floor(lo / step) * step : lo
	const end = options.domain === undefined ? Math.max(start + step, Math.ceil(hi / step) * step === hi && hi > start ? hi : Math.ceil(hi / step) * step) : hi
	const n = Math.max(1, Math.round((end - start) / step))
	const width = (end - start) / n
	const counts = new Array<number>(n).fill(0)
	for (const v of finite) {
		if (v < start || v > end) continue
		counts[Math.min(n - 1, Math.floor((v - start) / width))]! += 1
	}
	return counts.map((count, i) => ({ x0: start + i * width, x1: i === n - 1 ? end : start + (i + 1) * width, count }))
}

/** The value a fraction `p` of the way through the sorted values (0.5 the median), between neighbours. */
export const quantile = (values: ReadonlyArray<number>, p: number): number | null => {
	const sorted = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b)
	if (sorted.length === 0) return null
	const at = Math.min(1, Math.max(0, p)) * (sorted.length - 1)
	const below = Math.floor(at)
	return sorted[below]! + (sorted[Math.min(sorted.length - 1, below + 1)]! - sorted[below]!) * (at - below)
}

export const HistogramProps = /* @__PURE__ */ Schema.Struct({
	/** What the values are: "Response time, last hour". Names the chart. */
	label: Schema.String,
	values: Schema.Array(Schema.Number),
	/** What one value is, for counts: "request", "order"; "value" by default. */
	unit: Schema.optional(Schema.String),
	format: Schema.optional(ChartFormat),
	/** About how many bins; round steps may give a few more or fewer. */
	bins: Schema.optional(Schema.Number),
	/** The span drawn, when it shouldn't follow the values. */
	domain: Schema.optional(Schema.Tuple([Schema.Number, Schema.Number])),
	/** Lines across the bars: the median, a target, a limit. */
	markers: Schema.optional(Schema.Array(HistogramMarker)),
	/** The span picked with the slider, which shows only when this is set. The caller keeps it. */
	range: Schema.optional(Schema.Tuple([Schema.Number, Schema.Number])),
	/** What the slider moves by; a bin's width by default. */
	step: Schema.optional(Schema.Number),
	/** A second spread drawn over the first, in the same bins. */
	compare: Schema.optional(Schema.Array(Schema.Number)),
	/** Names the two in the legend: ["This week", "Last week"]. */
	names: Schema.optional(Schema.Tuple([Schema.String, Schema.String])),
	color: Schema.optional(ChartColor),
	/** Pixels; 200 by default. */
	height: Schema.optional(Schema.Number),
	/** Starts the ids inside it, unique on the page; "histogram" by default. */
	id: Schema.optional(Schema.String),
	locale: Schema.optional(Schema.String),
})
export type HistogramProps = typeof HistogramProps.Type

export const HistogramEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** The span moved, by the slider or a press on a bar; store it and pass it back as `range`. */
	ChangedRange: { range: Schema.Tuple([Schema.Number, Schema.Number]) },
	/** The person let go of the slider, or picked a bar: filter now. */
	CommittedRange: { range: Schema.Tuple([Schema.Number, Schema.Number]) },
})

const HistogramMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	PointedAt: { index: Schema.NullOr(Schema.Number) },
	PressedKey: { key: Schema.String },
	BlurredPlot: {},
	PressedBar: { index: Schema.Number, extend: Schema.Boolean },
	MovedRange: { range: Schema.Tuple([Schema.Number, Schema.Number]) },
	LetGoRange: { range: Schema.Tuple([Schema.Number, Schema.Number]) },
	ClickedReset: {},
	ToggledTable: {},
})

const styles = stylex.create({
	head: { display: "flex", flexWrap: "wrap", alignItems: "baseline", justifyContent: "space-between", gap: space.md },
	title: { margin: 0, fontSize: font.sm, fontWeight: weight.semibold, color: color.fg },
	summary: { margin: 0, fontSize: font.xs, color: color.muted, fontVariantNumeric: "tabular-nums" },
	strong: { color: color.fg, fontWeight: weight.semibold },
	// numbers run left to right on every page, as on the other charts
	body: { display: "grid", gap: space.xs, direction: "ltr" },
	plot: { display: "grid", gridTemplateColumns: "auto minmax(0, 1fr)", columnGap: space.sm },
	yAxis: { position: "relative", minInlineSize: "2.5ch" },
	yTick: { position: "absolute", insetInlineEnd: 0, transform: "translateY(50%)", fontSize: font.xs, color: color.muted, fontVariantNumeric: "tabular-nums", lineHeight: leading.solid, whiteSpace: "nowrap" },
	at: (bottom: string) => ({ bottom }),
	area: { containerType: "inline-size", position: "relative", borderBottomWidth: 1, borderBottomStyle: "solid", borderBottomColor: chart.axis },
	gridLine: { position: "absolute", insetInline: 0, borderTopWidth: 1, borderTopStyle: "solid", borderTopColor: chart.grid, pointerEvents: "none" },
	bars: { position: "absolute", inset: 0, display: "flex", alignItems: "flex-end", gap: 1 },
	col: {
		position: "relative",
		flexGrow: 1,
		flexBasis: 0,
		blockSize: "100%",
		display: "flex",
		alignItems: "flex-end",
		cursor: "default",
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		borderRadius: `${corner.tag} ${corner.tag} 0 0`,
	},
	colOn: { backgroundColor: color.hover },
	pressable: { cursor: "pointer" },
	bar: {
		inlineSize: "100%",
		backgroundColor: series.color,
		borderRadius: `calc(${corner.tag} - 3px) calc(${corner.tag} - 3px) 0 0`,
		transitionProperty: "opacity",
		transitionDuration: motion.base,
		transitionTimingFunction: motion.easeOut,
		"@media (prefers-reduced-motion: reduce)": { transitionDuration: "0s" },
	},
	barOut: { opacity: 0.25 },
	tall: (h: string) => ({ blockSize: h }),
	// the comparison: a step line at each bin's height
	ghost: { position: "absolute", insetInline: 0, borderTopWidth: 2, borderTopStyle: "solid", borderTopColor: color.fg, opacity: 0.55, pointerEvents: "none" },
	marker: { position: "absolute", insetBlock: 0, borderInlineStartWidth: 1, borderInlineStartStyle: "dashed", borderInlineStartColor: color.fg, pointerEvents: "none" },
	markerLabel: { position: "absolute", insetBlockStart: 0, insetInlineStart: 4, paddingInline: space.xxs, borderRadius: corner.tag, backgroundColor: color.panel, fontSize: font.xs, color: color.fg, whiteSpace: "nowrap", lineHeight: leading.label },
	// on a phone, close markers' labels take turns on two lines, so neither covers the other
	markerLabelBelow: { insetBlockStart: { default: 0, "@container (max-width: 480px)": "1.6em" } },
	markerLabelEnd: { insetInlineStart: "auto", insetInlineEnd: 4 },
	left: (start: string) => ({ insetInlineStart: start }),
	xAxis: { position: "relative", blockSize: "1.4em", marginInlineStart: 0 },
	xTick: { position: "absolute", insetBlockStart: 0, transform: "translateX(-50%)", fontSize: font.xs, color: color.muted, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" },
	xTickFirst: { transform: "none" },
	xTickLast: { transform: "translateX(-100%)" },
	detail: { margin: 0, minBlockSize: "1.5em", fontSize: font.xs, color: color.muted, fontVariantNumeric: "tabular-nums", direction: "ltr", unicodeBidi: "isolate" },
	foot: { display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: space.sm },
	legend: { display: "flex", flexWrap: "wrap", gap: space.md, margin: 0, padding: 0, listStyle: "none", fontSize: font.xs, color: color.muted },
	legendItem: { display: "inline-flex", alignItems: "center", gap: space.xs },
	swatch: { inlineSize: 10, blockSize: 10, borderRadius: `calc(${corner.tag} - 3px)`, backgroundColor: series.color },
	swatchLine: { inlineSize: 12, blockSize: 0, borderTopWidth: 2, borderTopStyle: "solid", borderTopColor: color.fg, opacity: 0.55 },
	button: {
		minBlockSize: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": 44 },
		paddingInline: space.md,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.control,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.xs,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
	},
	actions: { display: "flex", gap: space.sm },
})

const pct = (f: number) => `${(Math.max(0, Math.min(1, f)) * 100).toFixed(3)}%`

/** How a set of numbers is spread, in even bins, with markers, a range to pick and a second spread to compare. */
export const Histogram = /* @__PURE__ */ Html.component({
	name: "Histogram",
	props: HistogramProps,
	model: Schema.Struct({ active: Schema.NullOr(Schema.Number), keyed: Schema.Boolean, table: Schema.Boolean }),
	message: HistogramMessage,
	events: HistogramEvents,
	reads: { locale: localeSource },
}).make({
	init: () => ({ active: null, keyed: false, table: false }),
	update: {
		PointedAt: ($, { index }) => $.evolve({ active: index, keyed: false }),
		BlurredPlot: ($) => $.evolve({ active: null, keyed: false }),
		PressedKey: ($, { key }) => {
			const bins = histogramBins($.props.values, { bins: $.props.bins, domain: $.props.domain })
			if ((key === "Enter" || key === " ") && $.model.active !== null && $.props.range !== undefined) {
				const b = bins[$.model.active]!
				return $.emit(HistogramEvents.ChangedRange({ range: [b.x0, b.x1] })).emit(HistogramEvents.CommittedRange({ range: [b.x0, b.x1] }))
			}
			const next = stepFor(key, $.model.active, bins.length)
			return next === undefined ? $.model : $.evolve({ active: next, keyed: true })
		},
		PressedBar: ($, { index, extend }) => {
			const bins = histogramBins($.props.values, { bins: $.props.bins, domain: $.props.domain })
			const b = bins[index]
			if (b === undefined || $.props.range === undefined) return $.model
			// Shift stretches the span to take this bin in
			const range: readonly [number, number] = extend ? [Math.min($.props.range[0], b.x0), Math.max($.props.range[1], b.x1)] : [b.x0, b.x1]
			return $.emit(HistogramEvents.ChangedRange({ range })).emit(HistogramEvents.CommittedRange({ range }))
		},
		MovedRange: ($, { range }) => $.emit(HistogramEvents.ChangedRange({ range })),
		LetGoRange: ($, { range }) => $.emit(HistogramEvents.CommittedRange({ range })),
		ClickedReset: ($) => {
			const bins = histogramBins($.props.values, { bins: $.props.bins, domain: $.props.domain })
			if (bins.length === 0) return $.model
			const range: readonly [number, number] = [bins[0]!.x0, bins.at(-1)!.x1]
			return $.emit(HistogramEvents.ChangedRange({ range })).emit(HistogramEvents.CommittedRange({ range }))
		},
		ToggledTable: ($) => $.evolve({ table: !$.model.table }),
	},
	view: (h, model) => {
		const props = h.props
		const base = props.id ?? "histogram"
		const format = props.format
		const locale = localeOf(h, props.locale)
		const unit = props.unit ?? "value"
		const height = props.height ?? 200
		const bins = histogramBins(props.values, { bins: props.bins, domain: props.domain })
		const compare = props.compare === undefined || bins.length === 0 ? null : histogramBins(props.compare, { bins: bins.length, domain: [bins[0]!.x0, bins.at(-1)!.x1] })
		// the comparison's bins line up only when its domain gives the same count
		const ghost = compare !== null && compare.length === bins.length ? compare : null
		const total = bins.reduce((n, b) => n + b.count, 0)
		const ghostTotal = ghost?.reduce((n, b) => n + b.count, 0) ?? 0
		const top = Math.max(1, ...bins.map((b) => b.count), ...(ghost ?? []).map((b) => b.count))
		const tickStep = niceStep(top / 3)
		const yTop = Math.ceil(top / tickStep) * tickStep
		const yTicks = Array.from({ length: Math.round(yTop / tickStep) + 1 }, (_, i) => i * tickStep)
		const lo = bins[0]?.x0 ?? 0
		const hi = bins.at(-1)?.x1 ?? 1
		const across = (v: number) => (hi === lo ? 0 : (v - lo) / (hi - lo))
		const range = props.range
		const inRange = (b: HistogramBin) => range === undefined || (b.x1 > range[0] && b.x0 < range[1])
		const counted = range === undefined ? total : props.values.filter((v) => v >= range[0] && v <= range[1]).length
		const plural = (n: number) => `${formatValue(n, { style: "number" }, locale)} ${n === 1 ? unit : `${unit}s`}`
		const span = (b: HistogramBin) => `${formatValue(b.x0, format, locale)} to ${formatValue(b.x1, format, locale)}`
		const share = (n: number, of: number) => (of === 0 ? "0%" : formatValue(n / of, { style: "percent", digits: 0 }, locale))
		const active = model.active === null ? undefined : bins[model.active]
		const names = props.names ?? ["Now", "Before"]
		const said = active === undefined
			? ""
			: `${span(active)}: ${plural(active.count)}, ${share(active.count, total)}` + (ghost === null ? "" : `; ${names[1]} ${formatValue(ghost[model.active!]!.count, { style: "number" }, locale)}`)
		const xTicks = [lo, (lo + hi) / 2, hi]
		const step = props.step ?? (bins.length === 0 ? 1 : (hi - lo) / bins.length)
		const full = range !== undefined && range[0] <= lo && range[1] >= hi

		return h.figure.attrs({ "aria-labelledby": `${base}-label`, ...sx(frameStyles.root, slotOf(props.color, 0)) }).children(
			h.div.attrs(sx(styles.head)).children(
				h.figcaption.attrs({ id: `${base}-label`, ...sx(styles.title) }).children(props.label),
				h.p.attrs({ "aria-live": "polite", ...sx(styles.summary) }).children(
					range === undefined
						? plural(total)
						: h.span.children(...tParts(h, "histogram.countOfTotalInRange", { count: h.span.attrs(sx(styles.strong)).children(formatValue(counted, { style: "number" }, locale)), total: plural(props.values.length) })),
				),
			),
			model.table
				? DataTable(h, {
					caption: props.label,
					columns: ghost === null ? ["From", "To", "Count", "Share"] : ["From", "To", names[0], names[1]],
					rows: bins.map((b, i) => ({
						key: String(i),
						head: formatValue(b.x0, format, locale),
						cells: ghost === null
							? [formatValue(b.x1, format, locale), formatValue(b.count, { style: "number" }, locale), share(b.count, total)]
							: [formatValue(b.x1, format, locale), formatValue(b.count, { style: "number" }, locale), formatValue(ghost[i]!.count, { style: "number" }, locale)],
					})),
				}, true)
				: h.div.attrs(sx(styles.body)).children(
					h.div.attrs(sx(styles.plot)).children(
						h.div.attrs({ "aria-hidden": "true", ...sx(styles.yAxis, styles.tall(`${height}px`)) }).children(
							yTicks.map((t) => h.span.key(String(t)).attrs(sx(styles.yTick, styles.at(pct(t / yTop)))).children(formatShort(t, { style: "number" }, locale))),
						),
						h.div
							.attrs({
								tabindex: bins.length === 0 ? undefined : "0",
								role: "group",
								"aria-roledescription": t(h, "histogram.histogram"),
								"aria-label": `${props.label}. ${keyHelp}${(range === undefined ? "" : t(h, "histogram.enterPicksTheBin"))}`,
								...sx(styles.area, frameStyles.plot, styles.tall(`${height}px`)),
							})
							.on("keydown", ({ key }) => (navigationKeys.has(key) || ((key === "Enter" || key === " ") && range !== undefined) ? HistogramMessage.PressedKey({ key }) : undefined), { preventDefault: true })
							.on("blur", HistogramMessage.BlurredPlot())
							.on("pointerleave", HistogramMessage.PointedAt({ index: null }))
							.children(
								yTicks.slice(1).map((t) => h.span.key(`g${t}`).attrs({ "aria-hidden": "true", ...sx(styles.gridLine, styles.at(pct(t / yTop))) })),
								h.div.attrs({ "aria-hidden": "true", ...sx(styles.bars) }).children(
									bins.map((b, i) =>
										h.div
											.key(String(i))
											.attrs({ "data-bin": String(i), ...sx(styles.col, model.active === i && styles.colOn, range !== undefined && styles.pressable) })
											.on("pointerenter", HistogramMessage.PointedAt({ index: i }))
											.on("click", ({ shift }) => HistogramMessage.PressedBar({ index: i, extend: shift }))
											.children(
												h.span.attrs(sx(styles.bar, !inRange(b) && styles.barOut, styles.tall(pct(b.count / yTop)))),
												ghost === null ? null : h.span.attrs(sx(styles.ghost, styles.at(pct(ghost[i]!.count / yTop)))),
											)),
								),
								(props.markers ?? []).filter((m) => m.value >= lo && m.value <= hi).sort((a, b) => a.value - b.value).map((m, i) => {
									const at = across(m.value)
									return h.div.key(`m${m.label}`).attrs({ "aria-hidden": "true", ...sx(styles.marker, styles.left(pct(at))) }).children(
										h.span.attrs(sx(styles.markerLabel, at > 0.8 && styles.markerLabelEnd, i % 2 === 1 && styles.markerLabelBelow)).children(`${m.label} ${formatValue(m.value, format, locale)}`),
									)
								}),
							),
					),
					h.div.attrs(sx(styles.plot)).children(
						h.span.attrs({ "aria-hidden": "true", ...sx(styles.yAxis) }),
						h.div.attrs({ "aria-hidden": "true", ...sx(styles.xAxis) }).children(
							xTicks.map((t, i) => h.span.key(String(i)).attrs(sx(styles.xTick, i === 0 && styles.xTickFirst, i === 2 && styles.xTickLast, styles.left(pct(across(t))))).children(formatShort(t, format ?? { style: "number" }, locale))),
						),
					),
					range === undefined || bins.length === 0
						? null
						: h.div.attrs(sx(styles.plot)).children(
							h.span.attrs({ "aria-hidden": "true", ...sx(styles.yAxis) }),
							Slider(h, {
								key: `${base}-range`,
								label: t(h, "histogram.labelRange", { label: props.label }),
								hideLabel: true,
								value: [Math.max(lo, range[0]), Math.min(hi, range[1])] as const,
								min: lo,
								max: hi,
								step,
								format: (n) => formatValue(n, format, locale),
								onMove: ([a, b]) => HistogramMessage.MovedRange({ range: [a, b] }),
								onCommit: ([a, b]) => HistogramMessage.LetGoRange({ range: [a, b] }),
							}),
						),
					h.p.attrs({ "aria-hidden": "true", ...sx(styles.detail) }).children(said),
					model.keyed ? Announce(h, said) : null,
				),
			h.div.attrs(sx(styles.foot)).children(
				ghost === null
					? h.span
					: h.ul.attrs({ "aria-label": t(h, "histogram.legend"), ...sx(styles.legend) }).children(
						h.li.key("a").attrs(sx(styles.legendItem)).children(h.span.attrs({ "aria-hidden": "true", ...sx(styles.swatch) }), `${names[0]} · ${plural(total)}`),
						h.li.key("b").attrs(sx(styles.legendItem)).children(h.span.attrs({ "aria-hidden": "true", ...sx(styles.swatchLine) }), `${names[1]} · ${plural(ghostTotal)}`),
					),
				h.div.attrs(sx(styles.actions)).children(
					range === undefined || full ? null : h.button.key("reset").attrs({ type: "button", ...sx(styles.button) }).on("click", HistogramMessage.ClickedReset()).children(t(h, "histogram.resetRange")),
					h.button.key("table").attrs({ type: "button", "aria-pressed": model.table ? "true" : "false", ...sx(styles.button) }).on("click", HistogramMessage.ToggledTable()).children(model.table ? t(h, "histogram.showAsChart") : t(h, "histogram.showAsTable")),
				),
			),
		)
	},
})
