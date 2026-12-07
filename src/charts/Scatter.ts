import { Mount, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { sx } from "../Sx.ts"
import { color, font, motion, weight, family } from "../tokens.stylex.ts"
import { series as seriesVar } from "./chart.stylex.ts"
import { ChartColor, ChartFormat, ChartStatus } from "./Data.ts"
import { formatValue, tickFormatter } from "./Format.ts"
import { Announce, ChartState, DataTable, fallbackWidth, frameStyles, Legend, MeasureBox, navigationKeys, slotOf, stepFor, type TableData, Tooltip } from "./Frame.ts"
import { linear, niceTicks, round } from "./Scale.ts"
import { labels, localeOf, localeSource } from "../Locale.ts"
import { scatterLabels } from "../locale/en/scatter.ts"
import { EnterNew } from "../EnterNew.ts"

const { t } = labels(scatterLabels)

// K-SCATTER: how two measures go together, one dot per thing: accounts by seats and revenue, pages by
// load time and bounce rate, deals by size and days to close. A third measure can size the dots
// (a bubble chart). Several groups share the plot, each its own color, and the legend hides or shows
// them. The arrow keys read the dots from left to right; the table has every one.
//
//   ScatterChart(h, { props: { label: "Accounts", x: { label: "Seats" }, y: { label: "ARR", format }, series }, onEmit: { … } })

export const ScatterPoint = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	/** what the dot is: "Northwind", "/pricing" */
	label: Schema.String,
	x: Schema.Number,
	y: Schema.Number,
	/** a third measure, drawn as the dot's area */
	size: Schema.optional(Schema.Number),
})
export type ScatterPoint = typeof ScatterPoint.Type

export const ScatterSeries = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	label: Schema.String,
	points: Schema.Array(ScatterPoint),
	color: Schema.optional(ChartColor),
})
export type ScatterSeries = typeof ScatterSeries.Type

export const ScatterAxis = /* @__PURE__ */ Schema.Struct({
	label: Schema.String,
	format: Schema.optional(ChartFormat),
	/** start the axis at zero; on by default for y, off for x */
	zero: Schema.optional(Schema.Boolean),
})
export type ScatterAxis = typeof ScatterAxis.Type

export const ScatterProps = /* @__PURE__ */ Schema.Struct({
	label: Schema.String,
	series: Schema.Array(ScatterSeries),
	x: ScatterAxis,
	y: ScatterAxis,
	/** what `size` measures, for the tooltip and the table: { label: "Deals", format } */
	size: Schema.optional(Schema.Struct({ label: Schema.String, format: Schema.optional(ChartFormat) })),
	/** pixels; 300 by default */
	height: Schema.optional(Schema.Number),
	tableToggle: Schema.optional(Schema.Boolean),
	status: Schema.optional(ChartStatus),
	error: Schema.optional(Schema.String),
	/** what nothing-to-show means here */
	emptyText: Schema.optional(Schema.String),
	locale: Schema.optional(Schema.String),
})
export type ScatterProps = typeof ScatterProps.Type

const Message = /* @__PURE__ */ UiSchema.TaggedEnum({
	Resized: { width: Schema.Number },
	Hovered: { key: Schema.String },
	Left: {},
	Blurred: {},
	PressedKey: { key: Schema.String },
	Clicked: { key: Schema.String },
	ToggledSeries: { id: Schema.String },
	ClickedTableToggle: {},
	ClickedRetry: {},
})

export const ScatterEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** the dot being read, by pointer or keys; null when none */
	Highlighted: { series: Schema.NullOr(Schema.String), point: Schema.NullOr(Schema.String) },
	Selected: { series: Schema.String, point: Schema.String },
	RequestedRetry: {},
})
export type ScatterEvents = typeof ScatterEvents.Type

const styles = stylex.create({
	plot: { position: "relative" },
	dot: {
		fill: seriesVar.color,
		fillOpacity: 0.72,
		stroke: color.panel,
		strokeWidth: 1,
		transitionProperty: "fill-opacity",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.easeOut,
	},
	dim: { fillOpacity: 0.22 },
	active: { fillOpacity: 1, stroke: color.fg, strokeWidth: 2 },
	hit: { fill: "transparent", cursor: "pointer" },
	title: { fill: color.muted, fontSize: font.xs, fontFamily: family.sans, fontWeight: weight.medium },
})

const margin = { top: 26, right: 20, bottom: 44, left: 56 }

const keyOf = (seriesId: string, pointId: string) => `${seriesId}\u0000${pointId}`

interface Placed {
	readonly key: string
	readonly series: ScatterSeries
	readonly index: number
	readonly point: ScatterPoint
}

/** Every shown dot, in reading order: left to right, then bottom to top. */
export const scatterOrder = (series: ReadonlyArray<ScatterSeries>, hidden: ReadonlyArray<string>): ReadonlyArray<Placed> =>
	series
		.flatMap((s, index) => (hidden.includes(s.id) ? [] : s.points.map((point) => ({ key: keyOf(s.id, point.id), series: s, index, point }))))
		.sort((a, b) => a.point.x - b.point.x || a.point.y - b.point.y)

/** A dot's radius for its size: area follows the value, from 4px to 20px. Without sizes, 5px. */
export const radiusFor = (size: number | undefined, max: number) =>
	size === undefined || !(max > 0) ? 5 : round(4 + 16 * Math.sqrt(Math.max(0, size) / max))

export const ScatterChart = /* @__PURE__ */ Html.component({
	name: "ScatterChart",
	props: ScatterProps,
	model: Schema.Struct({ width: Schema.Number, active: Schema.NullOr(Schema.String), keyboard: Schema.Boolean, hidden: Schema.Array(Schema.String), table: Schema.Boolean }),
	message: Message,
	events: ScatterEvents,
	reads: { locale: localeSource },
	restore: (model) => ({ ...model, width: 0, active: null, keyboard: false }),
}).make({
	init: () => ({ width: 0, active: null, keyboard: false, hidden: [], table: false }),
	update: {
		Resized: ($, { width }) => $.evolve({ width }),
		Hovered: ($, { key }) => {
			if ($.model.active === key) return $.model
			const [series = "", point = ""] = key.split("\u0000")
			return $.evolve({ active: key, keyboard: false }).emit(ScatterEvents.Highlighted({ series, point }))
		},
		Left: ($) => ($.model.active === null || $.model.keyboard ? $.model : $.evolve({ active: null }).emit(ScatterEvents.Highlighted({ series: null, point: null }))),
		Blurred: ($) => ($.model.active === null ? $.model : $.evolve({ active: null, keyboard: false }).emit(ScatterEvents.Highlighted({ series: null, point: null }))),
		PressedKey: ($, { key }) => {
			const order = scatterOrder($.props.series, $.model.hidden)
			if (key === "Escape") return $.model.active === null ? $.model : $.evolve({ active: null, keyboard: false }).emit(ScatterEvents.Highlighted({ series: null, point: null }))
			if (key === "Enter" || key === " ") {
				const at = order.find((p) => p.key === $.model.active)
				return at === undefined ? $.model : $.emit(ScatterEvents.Selected({ series: at.series.id, point: at.point.id }))
			}
			const at = order.findIndex((p) => p.key === $.model.active)
			// Up and Down move along the same reading order, so every arrow does something
			// physical arrows: the x axis runs left to right in every direction (the plot is drawn ltr), and Up reads on like Right
			const mapped = key === "ArrowUp" ? "ArrowRight" : key === "ArrowDown" ? "ArrowLeft" : key
			const next = stepFor(mapped, at === -1 ? null : at, order.length)
			const target = next === undefined ? undefined : order[next]
			if (target === undefined) return $.model
			return $.evolve({ active: target.key, keyboard: true }).emit(ScatterEvents.Highlighted({ series: target.series.id, point: target.point.id }))
		},
		Clicked: ($, { key }) => {
			const [series = "", point = ""] = key.split("\u0000")
			return $.emit(ScatterEvents.Selected({ series, point }))
		},
		ToggledSeries: ($, { id }) => $.evolve({ hidden: (h) => (h.includes(id) ? h.filter((x) => x !== id) : [...h, id]), active: null }),
		ClickedTableToggle: ($) => $.evolve({ table: (t) => !t, active: null }),
		ClickedRetry: ($) => $.emit(ScatterEvents.RequestedRetry()),
	},
	view: (h, model) => {
		const props = h.props
		const locale = localeOf(h, props.locale)
		const width = model.width || fallbackWidth
		const height = props.height ?? 300
		const status = props.status ?? "ready"
		const shown = scatterOrder(props.series, model.hidden)
		const all = props.series.flatMap((s) => s.points)
		const everyHidden = props.series.length > 0 && props.series.every((s) => model.hidden.includes(s.id))
		const state = ChartState(h, {
			status,
			height,
			empty: all.length === 0,
			emptyText: props.emptyText ?? t(h, "scatter.nothingToPlotYet"),
			error: props.error,
			retry: Message.ClickedRetry(),
			...(everyHidden ? { allHidden: Message.ToggledSeries({ id: props.series[0]?.id ?? "" }) } : {}),
		})
		const sizeMax = Math.max(0, ...all.map((p) => p.size ?? 0))
		const read = (p: ScatterPoint) => [
			`${props.x.label} ${formatValue(p.x, props.x.format, locale)}`,
			`${props.y.label} ${formatValue(p.y, props.y.format, locale)}`,
			...(props.size === undefined || p.size === undefined ? [] : [`${props.size.label} ${formatValue(p.size, props.size.format, locale)}`]),
		]
		const many = props.series.length > 1
		const table: TableData = {
			caption: t(h, "scatter.labelLabelAgainstLabel2", { label: props.label, label2: props.y.label, label3: props.x.label }),
			columns: [many ? "Point" : "Name", ...(many ? ["Group"] : []), props.x.label, props.y.label, ...(props.size === undefined ? [] : [props.size.label])],
			rows: props.series.flatMap((s) =>
				s.points.map((p) => ({
					key: keyOf(s.id, p.id),
					head: p.label,
					cells: [...(many ? [s.label] : []), formatValue(p.x, props.x.format, locale), formatValue(p.y, props.y.format, locale), ...(props.size === undefined ? [] : [formatValue(p.size, props.size.format, locale)])],
				}))),
		}
		const toggle = props.tableToggle !== false && state === undefined && h.button
			.attrs({ type: "button", "aria-pressed": `${model.table}`, ...sx(frameStyles.tableToggle) })
			.on("click", Message.ClickedTableToggle())
			.children(model.table ? t(h, "scatter.viewAsChart") : t(h, "scatter.viewAsTable"))
		const legend = many && Legend(h, {
			label: t(h, "scatter.labelGroups", { label: props.label }),
			entries: props.series.map((s, i) => ({ id: s.id, label: s.label, color: s.color, index: i, shape: "box", hidden: model.hidden.includes(s.id) })),
			toggle: (id) => Message.ToggledSeries({ id }),
		})
		const top = h.div.attrs(sx(frameStyles.top)).children(legend === false ? h.span : legend, toggle)
		const measure = h.div.attrs(sx(styles.plot)).onMount(MeasureBox({}).pipe(Mount.map((w) => Message.Resized({ width: w }))))
		if (state !== undefined && !everyHidden) return h.figure.attrs({ "aria-label": props.label, ...sx(frameStyles.root) }).children(measure.children(state))
		if (state !== undefined) return h.figure.attrs({ "aria-label": props.label, ...sx(frameStyles.root) }).children(top, measure.children(state))
		if (model.table) return h.figure.attrs({ "aria-label": props.label, ...sx(frameStyles.root) }).children(top, measure.children(DataTable(h, table, true)))

		const xs = shown.map((p) => p.point.x)
		const ys = shown.map((p) => p.point.y)
		const xTicks = niceTicks(props.x.zero === true ? Math.min(0, ...xs) : Math.min(...xs), Math.max(...xs), Math.max(2, Math.min(8, Math.floor((width - margin.left) / 80))))
		const yTicks = niceTicks(props.y.zero === false ? Math.min(...ys) : Math.min(0, ...ys), Math.max(...ys), Math.max(2, Math.min(6, Math.floor(height / 60))))
		const plotRight = width - margin.right
		const plotBottom = height - margin.bottom
		const sx0 = linear(xTicks.min, xTicks.max, margin.left, plotRight)
		const sy0 = linear(yTicks.min, yTicks.max, plotBottom, margin.top)
		const xLabel = tickFormatter(xTicks.values, props.x.format, locale)
		const yLabel = tickFormatter(yTicks.values, props.y.format, locale)
		const active = shown.find((p) => p.key === model.active)
		// the largest dots first, so small ones on top stay reachable
		const drawOrder = [...shown].sort((a, b) => (b.point.size ?? 0) - (a.point.size ?? 0))
		const dots = drawOrder.map((p) => {
			const cx = round(sx0(p.point.x))
			const cy = round(sy0(p.point.y))
			const r = radiusFor(p.point.size, sizeMax)
			return h.g.key(p.key).attrs(sx(slotOf(p.series.color, p.index))).children(
				h.circle.attrs({ cx: String(cx), cy: String(cy), r: String(r), ...sx(styles.dot, active !== undefined && active.key !== p.key && styles.dim, active?.key === p.key && styles.active) }),
				h.circle
					.attrs({ cx: String(cx), cy: String(cy), r: String(Math.max(r, 12)), ...sx(styles.hit) })
					.on("pointerenter", Message.Hovered({ key: p.key }))
					.on("pointerdown", Message.Hovered({ key: p.key }))
					.on("click", Message.Clicked({ key: p.key })),
			)
		})
		const tip = active !== undefined && Tooltip(h, {
			x: sx0(active.point.x),
			y: Math.max(0, sy0(active.point.y) - 24),
			width,
			title: many ? `${active.point.label} · ${active.series.label}` : active.point.label,
			rows: [
				{ id: "x", label: props.x.label, value: formatValue(active.point.x, props.x.format, locale), color: active.series.color, index: active.index, shape: "box" },
				{ id: "y", label: props.y.label, value: formatValue(active.point.y, props.y.format, locale), color: active.series.color, index: active.index, shape: "box" },
				...(props.size === undefined || active.point.size === undefined
					? []
					: [{ id: "s", label: props.size.label, value: formatValue(active.point.size, props.size.format, locale), color: active.series.color, index: active.index, shape: "box" as const }]),
			],
		})
		return h.figure.attrs({ "aria-label": props.label, "aria-busy": `${status === "refreshing"}`, ...sx(frameStyles.root) }).children(
			top,
			measure.children(
				h.div
					.attrs({
						tabindex: "0",
						role: "application",
						"aria-roledescription": t(h, "scatter.scatterChart"),
						"aria-label": t(h, "scatter.labelLabelAgainstLabel", { label: props.label, label2: props.y.label, label3: props.x.label, length: shown.length }),
						...sx(frameStyles.plot, status === "refreshing" && frameStyles.busy),
					})
					.on("keydown", ({ key }) => (navigationKeys.has(key) || key === "Enter" || key === " " || (key === "Escape" && active !== undefined) ? Message.PressedKey({ key }) : undefined), { preventDefault: true })
					.on("pointerleave", Message.Left())
					.on("blur", Message.Blurred())
					.children(
						h.svg.attrs({ direction: "ltr", width: String(width), height: String(height), viewBox: `0 0 ${width} ${height}`, "aria-hidden": "true", ...sx(frameStyles.svg, frameStyles.enterFade) }).onMount(EnterNew({ key: "" })).children(
							...yTicks.values.map((v) => h.g.key(`y${v}`).children(
								h.line.attrs({ x1: String(margin.left), x2: String(plotRight), y1: String(round(sy0(v))), y2: String(round(sy0(v))), ...sx(v === 0 ? frameStyles.axis : frameStyles.grid) }),
								h.svgText.attrs({ x: String(margin.left - 8), y: String(round(sy0(v)) + 4), "text-anchor": "end", ...sx(frameStyles.tick) }).children(yLabel(v)),
							)),
							...xTicks.values.map((v) => h.g.key(`x${v}`).children(
								h.line.attrs({ x1: String(round(sx0(v))), x2: String(round(sx0(v))), y1: String(margin.top), y2: String(plotBottom), ...sx(frameStyles.grid) }),
								h.svgText.attrs({ x: String(round(sx0(v))), y: String(plotBottom + 16), "text-anchor": "middle", ...sx(frameStyles.tick) }).children(xLabel(v)),
							)),
							h.line.attrs({ x1: String(margin.left), x2: String(plotRight), y1: String(plotBottom), y2: String(plotBottom), ...sx(frameStyles.axis) }),
							h.svgText.attrs({ x: String(plotRight), y: String(height - 6), "text-anchor": "end", ...sx(styles.title) }).children(`${props.x.label} →`),
							h.svgText.attrs({ x: String(margin.left), y: "12", "text-anchor": "start", ...sx(styles.title) }).children(`↑ ${props.y.label}`),
							...dots,
						),
						tip,
					),
			),
			Announce(h, model.keyboard && active !== undefined ? `${active.point.label}${many ? `, ${active.series.label}` : ""}: ${read(active.point).join(", ")}.` : ""),
			DataTable(h, table, false),
		)
	},
})

