import { Pressable } from "@effect/ui-native/kit/Pressable"
import type * as Native from "@effect/ui-native/Native"
import type { ChartFormat, ChartSeries, ChartStatus, ChartX, ChartXAxis } from "../charts/Data.ts"
import { chartLayout, type ChartType, type Layout, readingAt, shapeOf } from "../charts/ChartLayout.ts"
import { chartPalette, seriesColor } from "../charts/Shapes.ts"
import { labels, localeRead } from "../locale/labels.ts"
import { chartLabels } from "../locale/en/chart.ts"
import { frameLabels } from "../locale/en/frame.ts"
import { Button } from "./Button.ts"
import { Drawing, Shape } from "./Icon.ts"
import { type Theme, themed, themeOf, pressFeedback, lineOf } from "./Theme.ts"
import { a11yState } from "./AccessibilityState.ts"

const { t } = labels({ ...chartLabels, ...frameLabels })

// Line, area, bar and combo charts on a phone, from the browser's layout: the same axes, ticks and
// paths at the phone's width. There's no hover: the values at the x being read sit above the plot,
// the latest by default, and with `onSelect` each x is a button that reads it, which a screen reader
// steps through one by one. The app keeps `active` and, if it wants, `hidden`.
//
//   Chart(h, { type: "area", label: "Revenue", series, x: { kind: "time" }, width: model.width,
//     active: model.reading, onSelect: (x) => Message.Read({ x }) })

export interface ChartOptions<M> {
	readonly type: ChartType
	/** what the chart shows, for screen readers: "Monthly recurring revenue" */
	readonly label: string
	readonly series: ReadonlyArray<ChartSeries>
	/** the x axis: categories in the order given (the default), or time */
	readonly x?: ChartXAxis | undefined
	/** how values read; a series' own format wins for it */
	readonly format?: ChartFormat | undefined
	/** a combo chart's end axis format */
	readonly endFormat?: ChartFormat | undefined
	/** stack areas or bars; `percent` shows each x as shares of 100% */
	readonly stacked?: "none" | "stacked" | "percent" | undefined
	/** bars run sideways, categories down the side: for long names or ranked lists */
	readonly horizontal?: boolean | undefined
	readonly curve?: "linear" | "smooth" | "step" | undefined
	/** a dot on every point, when there's room for them */
	readonly markers?: boolean | undefined
	/** start the value axis at zero; bars and areas always do. True by default */
	readonly zero?: boolean | undefined
	/** the plot's height in points, axes included; 200 by default */
	readonly height?: number | undefined
	/** series ids to hide */
	readonly hidden?: ReadonlyArray<string> | undefined
	/** false hides the legend; it shows by default for two or more series */
	readonly legend?: boolean | undefined
	readonly status?: ChartStatus | undefined
	/** what went wrong, said plainly, under "Couldn't load this chart." */
	readonly error?: string | undefined
	/** what an empty chart says: "No deploys in this period." */
	readonly empty?: string | undefined
	readonly locale?: string | undefined
	/** the chart's width in points; 320 by default. A screen passes the window's width less its margins */
	readonly width?: number | undefined
	/** the x being read, shown above the plot; the latest by default */
	readonly active?: ChartX | null | undefined
	/** makes each x a button that reads it */
	readonly onSelect?: ((x: ChartX) => M) | undefined
	/** makes the legend's series buttons that hide or show them */
	readonly onToggle?: ((id: string, hidden: boolean) => M) | undefined
	/** shows Retry when the chart couldn't load */
	readonly onRetry?: M | undefined
	/** names it for tests: `Locator.testId(...)` */
	readonly testID?: string | undefined
}

const styles = themed((t) => ({
	root: { gap: t.space.md, alignSelf: "stretch" },
	reading: { gap: t.space.xxs, minHeight: 40 },
	readingTitle: { ...t.type.body, fontSize: t.font.sm, color: t.color.muted },
	readingRows: { flexDirection: "row", flexWrap: "wrap", columnGap: t.space.lg, rowGap: t.space.xxs },
	readingRow: { flexDirection: "row", alignItems: "center", gap: t.space.xs },
	readingValue: { ...t.type.control, color: t.color.fg, fontVariant: ["tabular-nums"] },
	readingLabel: { ...t.type.body, fontSize: t.font.sm, color: t.color.muted },
	plot: { position: "relative", overflow: "hidden" },
	tick: { position: "absolute", fontSize: t.font.xs, lineHeight: lineOf(t, "label", t.font.xs), color: t.color.muted, fontVariant: ["tabular-nums"] },
	value: { position: "absolute", fontSize: t.font.xs, lineHeight: lineOf(t, "label", t.font.xs), color: t.color.fg, fontVariant: ["tabular-nums"] },
	column: { position: "absolute", top: 0, bottom: 0 },
	legend: { flexDirection: "row", flexWrap: "wrap", columnGap: t.space.lg, rowGap: t.space.xs },
	key: { flexDirection: "row", alignItems: "center", gap: t.space.xs, minHeight: 24 },
	keyPressable: { minHeight: t.density.control },
	keyPressed: { opacity: t.state.pressed },
	keyOff: { opacity: 0.45 },
	keyLabel: { ...t.type.body, fontSize: t.font.sm, color: t.color.fg },
	// fixed shape: a legend key, the shape of the chart's mark
	swatch: { width: 10, height: 10, borderRadius: 3 },
	swatchLine: { width: 12, height: 3, borderRadius: t.corner.pill },
	state: { alignItems: "center", justifyContent: "center", gap: t.space.sm, borderRadius: t.corner.card, padding: t.space.lg },
	stateText: { ...t.type.body, fontSize: t.font.sm, color: t.color.muted, textAlign: "center" },
	stateDanger: { ...t.type.control, color: t.color.danger, textAlign: "center" },
} as const))

const pick = (pair: readonly [string, string], theme: Theme) => pair[theme.scheme === "dark" ? 1 : 0]

/** The swatch beside a series' name: a box for bars and areas, a line for lines. */
export const swatchStyle = (theme: Theme, color: string, shape: "box" | "line" | "dashed") => {
	const s = styles(theme)
	return shape === "box" ? { ...s.swatch, backgroundColor: color } : { ...s.swatchLine, backgroundColor: color, opacity: shape === "dashed" ? 0.6 : 1 }
}

const box = 80

/** Where the x being read sits: `active` if it's on the chart, else the latest. */
const activeIndex = (layout: Layout, active: ChartX | null | undefined): number => {
	const n = layout.keys.length
	const at = active === undefined || active === null ? -1 : layout.keys.findIndex((k) => k === active)
	if (at >= 0) return at
	// unchosen, it reads the latest x that holds a value: a day with no ratings yet has nothing to say
	for (let i = n - 1; i >= 0; i--) if (layout.marks.some((m) => m.tops[i] !== null && m.tops[i] !== undefined)) return i
	return n - 1
}

/** A line, area, bar or combo chart, with the values at one x above it. */
export const Chart = <M>(h: Native.H<M>, options: ChartOptions<M>) => {
	const theme = themeOf(h)
	const s = styles(theme)
	const width = options.width ?? 320
	const height = options.height ?? 200
	const status = options.status ?? "ready"
	const locale = options.locale ?? localeRead(h)?.locale
	const props = { ...options, height, locale }
	const root = h.view.style(s.root).prop("testID", options.testID)
	const placeholder = { ...s.state, width, height, backgroundColor: theme.color.raised }
	if (status === "loading") {
		return root.children(h.view.style(placeholder).prop("role", "progressbar").prop("accessible", true).prop("accessibilityLabel", t(h, "frame.loadingChart")))
	}
	if (status === "error") {
		return root.children(
			h.view.style(placeholder).prop("accessibilityLiveRegion", "polite").children(
				h.text.style(s.stateDanger).children(t(h, "frame.couldnTLoadThis")),
				options.error === undefined ? null : h.text.style(s.stateText).children(options.error),
				options.onRetry === undefined ? null : Button(h, { label: t(h, "frame.retry"), onPress: options.onRetry, size: "sm" }),
			),
		)
	}
	if (options.series.every((x) => x.points.every((p) => p.y === null))) {
		return root.children(h.view.style(placeholder).children(h.text.style(s.stateText).children(options.empty ?? t(h, "chart.noDataForThis"))))
	}
	const hidden = options.hidden ?? []
	const layout = chartLayout(props, width, hidden)
	const horizontal = options.type === "bar" && options.horizontal === true
	const n = layout.keys.length
	const at = activeIndex(layout, options.active)
	const reading = at < 0 ? undefined : readingAt(props, layout, at)
	const grid = pick(chartPalette.grid, theme)
	const axis = pick(chartPalette.axis, theme)
	const colorOf = (series: ChartSeries, index: number) => seriesColor(series.color, index, theme.scheme, theme.color.accent)

	// gridlines, the zero line, then each series' marks, and a rule at the x being read
	const shapes = [
		...layout.yTicks.map((tick) =>
			Shape(h, {
				key: `g${tick.at}`,
				d: horizontal ? `M${tick.at},${layout.top}V${layout.bottom}` : `M${layout.left},${tick.at}H${layout.right}`,
				stroke: tick.zero ? axis : grid,
				strokeWidth: 1,
			})),
		...layout.marks.flatMap((mark) => {
			const color = colorOf(mark.series, mark.index)
			const dash = mark.series.line === "dashed" ? [4, 3] : undefined
			// bars dim around one the reader chose, not around the latest
			const chosen = options.active !== undefined && options.active !== null && at >= 0
			const dim = mark.kind === "bar" && chosen ? (i: number) => (i === at ? 1 : 0.55) : () => 1
			return [
				mark.area === undefined ? null : Shape(h, { key: `${mark.id}-area`, d: mark.area, fill: color, fillOpacity: 0.16 }),
				...(mark.bars ?? []).map((bar) => Shape(h, { key: `${mark.id}-${bar.key}`, d: bar.d, fill: color, fillOpacity: dim(bar.key) })),
				mark.line === undefined ? null : Shape(h, { key: `${mark.id}-line`, d: mark.line, stroke: color, strokeWidth: 2, ...(dash === undefined ? {} : { dash }) }),
				...(mark.dots ?? []).map(([x, y], k) => Shape(h, { key: `${mark.id}-dot${k}`, d: dot(x, y, 2.5), fill: color })),
			]
		}),
		at < 0 || layout.banded ? null : Shape(h, { key: "rule", d: `M${layout.position(at)},${layout.top}V${layout.bottom}`, stroke: axis, strokeWidth: 1 }),
		...(at < 0 || layout.banded ? [] : layout.marks.flatMap((mark) => {
			const y = mark.tops[at]
			return y === null || y === undefined ? [] : [Shape(h, { key: `${mark.id}-at`, d: dot(layout.position(at), y, 4), fill: colorOf(mark.series, mark.index), stroke: theme.color.panel, strokeWidth: 2 })]
		})),
	]

	const tickText = (key: string, label: string, style: Native.TextStyle) =>
		h.text.key(key).style({ ...s.tick, ...style }).prop("numberOfLines", 1).children(label)
	// physical sides: the chart's x axis runs left to right in every language, as in the browser
	const labelsDrawn = [
		...layout.yTicks.map((tick) =>
			horizontal
				? tickText(`y${tick.at}`, tick.label, { left: tick.at - box / 2, width: box, top: layout.bottom + 6, textAlign: "center" })
				: tickText(`y${tick.at}`, tick.label, { left: 0, width: layout.left - 6, top: tick.at - 7, textAlign: "right" })),
		...layout.endTicks.map((tick) => tickText(`e${tick.at}`, tick.label, { left: layout.right + 4, width: width - layout.right - 4, top: tick.at - 7 })),
		...layout.xTicks.map((tick) =>
			horizontal
				? tickText(`x${tick.at}`, tick.label, { left: 0, width: layout.left - 8, top: tick.at - 7, textAlign: "right" })
				: tickText(`x${tick.at}`, tick.label, {
					left: tick.anchor === "start" ? tick.at : tick.anchor === "end" ? tick.at - box : tick.at - box / 2,
					width: box,
					top: layout.bottom + 6,
					textAlign: tick.anchor === "start" ? "left" : tick.anchor === "end" ? "right" : "center",
				})),
		...layout.valueLabels.map((v) => h.text.key(v.key).style({ ...s.value, left: v.x, top: v.y - 7 }).children(v.text)),
	]

	const said = (i: number) => {
		const r = readingAt(props, layout, i)
		return `${r.title}: ${r.rows.map((row) => `${row.label} ${row.value}`).join(", ")}${r.total === undefined ? "" : `, ${t(h, "frame.total")} ${r.total}`}`
	}
	// with onSelect, each x is a column (a row, sideways) to press, read out as its values
	const onSelect = options.onSelect
	const columns = onSelect === undefined || n === 0
		? []
		: layout.keys.map((key, i) => {
			const span = layout.banded
				? horizontal ? (layout.bottom - layout.top) / n : (layout.right - layout.left) / n
				: n === 1 ? layout.right - layout.left : (layout.right - layout.left) / (n - 1)
			const start = layout.banded ? (horizontal ? layout.top : layout.left) + i * span : layout.position(i) - span / 2
			const place = horizontal ? { top: start, height: span, left: 0, right: 0 } : { left: start, width: span, top: 0, bottom: 0 }
			return Pressable(h, { onPress: onSelect(key) })
				.key(`c${i}`)
				.style({ ...s.column, ...place })
				.prop("role", "button")
				.prop("accessibilityLabel", said(i))
				.prop("accessibilityState", a11yState({ selected: i === at }))
		})
	const summary = `${options.label}, ${t(h, "chart.chart")}. ${reading === undefined ? "" : said(at)}`
	const plot = h.view
		.style({ ...s.plot, width, height })
		.prop("accessible", onSelect === undefined)
		.prop("role", onSelect === undefined ? "img" : undefined)
		.prop("accessibilityLabel", onSelect === undefined ? summary : undefined)
		.children(
			Drawing(h, { width, height }, shapes),
			h.view.style({ position: "absolute", top: 0, left: 0, width, height }).prop("importantForAccessibility", "no-hide-descendants").prop("accessibilityElementsHidden", true).children(...labelsDrawn),
			...columns,
		)

	const readout = reading === undefined
		? null
		: h.view.style(s.reading).prop("accessibilityLiveRegion", "polite").prop("importantForAccessibility", onSelect === undefined ? "no-hide-descendants" : "auto").children(
			h.text.style(s.readingTitle).children(reading.title),
			h.view.style(s.readingRows).children(
				...reading.rows.map((row) =>
					h.view.key(row.id).style(s.readingRow).children(
						h.view.style(swatchStyle(theme, seriesColor(row.color, row.index, theme.scheme, theme.color.accent), row.shape)),
						h.text.style(s.readingValue).children(row.value),
						reading.rows.length > 1 ? h.text.style(s.readingLabel).children(row.label) : null,
					)),
				reading.total === undefined ? null : h.view.key("total").style(s.readingRow).children(h.text.style(s.readingValue).children(reading.total), h.text.style(s.readingLabel).children(t(h, "frame.total"))),
			),
		)

	const showLegend = options.legend ?? options.series.length > 1
	const onToggle = options.onToggle
	const legend = !showLegend
		? null
		: h.view.style(s.legend).prop("role", onToggle === undefined ? undefined : "list").prop("accessibilityLabel", t(h, "chart.labelSeries", { label: options.label })).children(
			...options.series.map((series, index) => {
				const off = hidden.includes(series.id)
				const inner = [
					h.view.style(swatchStyle(theme, colorOf(series, index), shapeOf(props, series))),
					h.text.style(s.keyLabel).prop("numberOfLines", 1).children(series.label),
				]
				if (onToggle === undefined) return h.view.key(series.id).style({ ...s.key, ...(off ? s.keyOff : {}) }).children(...inner)
				return Pressable(h, { onPress: onToggle(series.id, !off), props: { ...pressFeedback(s.keyPressed) } })
					.key(series.id)
					.style({ ...s.key, ...s.keyPressable, ...(off ? s.keyOff : {}) })
					.prop("role", "switch")
					.prop("accessibilityLabel", series.label)
					.prop("accessibilityState", a11yState({ checked: !off }))
					.children(...inner)
			}),
		)
	const allHidden = layout.visible.length === 0
	return root.children(
		allHidden ? null : readout,
		allHidden ? h.view.style(placeholder).children(h.text.style(s.stateText).children(t(h, "frame.everySeriesIsHidden"))) : plot,
		legend,
	)
}

/** A round dot at (x, y), as a path. */
export const dot = (x: number, y: number, r: number) => `M${x - r},${y}a${r},${r} 0 1,0 ${r * 2},0a${r},${r} 0 1,0 ${-r * 2},0`
