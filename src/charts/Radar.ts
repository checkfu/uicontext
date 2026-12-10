import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { sx } from "../Sx.ts"
import { color, corner, font, motion, space, weight, family } from "../tokens.stylex.ts"
import { chart, series as seriesVar } from "./chart.stylex.ts"
import { ChartColor, ChartFormat } from "./Data.ts"
import { formatValue } from "./Format.ts"
import { Announce, DataTable, frameStyles, Legend, slotOf } from "./Frame.ts"
import { labels, localeOf, localeSource } from "../Locale.ts"
import { radarLabels } from "../locale/en/radar.ts"

const { t } = labels(radarLabels)

// RadarChart: a few things scored on the same handful of measures, each a shape around one center:
// two plans by price, speed, support and storage; a candidate against the role; a model's evals this
// release and last. Each measure is a spoke; point at or arrow round to one and every shape's value
// on it lines up beside the chart. The legend hides a shape, and Show as table gives the numbers.
// Keep it to three to eight measures and a few shapes; past that, bars read better.
//
//   RadarChart(h, { props: { label: "Plans compared", axes: [{ id: "price", label: "Price" }, …],
//     series: [{ id: "team", label: "Team", values: { price: 7, speed: 8 } }, …], max: 10 } })
//
// `radarPoint` places a value on a spoke, for a mark of your own.

export const RadarAxis = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	label: Schema.String,
	/** This spoke's top, when its scale isn't the chart's. */
	max: Schema.optional(Schema.Number),
})
export type RadarAxis = typeof RadarAxis.Type

export const RadarSeries = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	label: Schema.String,
	/** A value per axis id; a missing one sits at the center. */
	values: Schema.Record(Schema.String, Schema.Number),
	color: Schema.optional(ChartColor),
	/** Draw it dashed, as the one compared against: last release, the target. */
	dashed: Schema.optional(Schema.Boolean),
})
export type RadarSeries = typeof RadarSeries.Type

const size = 400
const center = size / 2
const radius = 140

/** Where `value` of `max` sits on spoke `index` of `count`, clockwise from the top, in a 400-unit square. */
export const radarPoint = (index: number, count: number, value: number, max: number) => {
	const angle = -Math.PI / 2 + (index * 2 * Math.PI) / Math.max(1, count)
	const r = radius * Math.min(1, Math.max(0, max === 0 ? 0 : value / max))
	return { x: center + r * Math.cos(angle), y: center + r * Math.sin(angle), angle }
}

export const RadarChartProps = /* @__PURE__ */ Schema.Struct({
	/** What's compared: "Plans compared". Names the chart. */
	label: Schema.String,
	axes: Schema.Array(RadarAxis),
	series: Schema.Array(RadarSeries),
	/** Every spoke's top; the largest value by default. */
	max: Schema.optional(Schema.Number),
	format: Schema.optional(ChartFormat),
	/** Rings drawn inside; 4 by default. */
	rings: Schema.optional(Schema.Number),
	/** Starts the ids inside it, unique on the page; "radar" by default. */
	id: Schema.optional(Schema.String),
	locale: Schema.optional(Schema.String),
})
export type RadarChartProps = typeof RadarChartProps.Type

const RadarChartMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	PointedAt: { index: Schema.NullOr(Schema.Number) },
	PressedKey: { key: Schema.String },
	BlurredPlot: {},
	ToggledSeries: { id: Schema.String },
	ToggledTable: {},
})

const styles = stylex.create({
	layout: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.xl },
	plot: { flexGrow: 1, flexBasis: "18rem", maxInlineSize: "30rem", minInlineSize: 0 },
	svg: { display: "block", inlineSize: "100%", blockSize: "auto", overflow: "visible" },
	ring: { fill: "none", stroke: chart.grid, strokeWidth: 1 },
	spoke: { stroke: chart.grid, strokeWidth: 1 },
	spokeOn: { stroke: color.muted },
	// fixed shape: chart units in the SVG's viewBox, which scales with the chart
	axisLabel: { fill: color.muted, fontSize: 19, fontFamily: family.sans },
	axisLabelOn: { fill: color.fg, fontWeight: weight.semibold },
	shape: {
		fill: seriesVar.color,
		fillOpacity: 0.14,
		stroke: seriesVar.color,
		strokeWidth: 2,
		strokeLinejoin: "round",
		transitionProperty: "fill-opacity",
		transitionDuration: motion.fast,
	},
	shapeDashed: { fillOpacity: 0, strokeDasharray: "6 5" },
	dot: { fill: seriesVar.color, stroke: color.panel, strokeWidth: 2 },
	hit: { fill: "transparent", cursor: "default" },
	detail: { display: "grid", gap: space.sm, flexBasis: "12rem", flexGrow: 1, minInlineSize: 0 },
	detailTitle: { margin: 0, fontSize: font.sm, fontWeight: weight.semibold, color: color.fg, minBlockSize: "1.4em" },
	rows: { display: "grid", gridTemplateColumns: "auto minmax(0, 1fr) auto", columnGap: space.sm, rowGap: space.xs, alignItems: "center", margin: 0, padding: 0, listStyle: "none", fontSize: font.sm },
	row: { display: "contents" },
	key: { inlineSize: 10, blockSize: 10, borderRadius: corner.pill, backgroundColor: seriesVar.color },
	name: { color: color.muted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	value: { fontWeight: weight.semibold, fontVariantNumeric: "tabular-nums", textAlign: "end", color: color.fg },
	hint: { margin: 0, fontSize: font.xs, color: color.muted },
	foot: { display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: space.sm },
})

/** A few things scored on the same measures, each a shape round one center. */
export const RadarChart = /* @__PURE__ */ Html.component({
	name: "RadarChart",
	props: RadarChartProps,
	model: Schema.Struct({ active: Schema.NullOr(Schema.Number), keyed: Schema.Boolean, hidden: Schema.Array(Schema.String), table: Schema.Boolean }),
	message: RadarChartMessage,
	reads: { locale: localeSource },
}).make({
	init: () => ({ active: null, keyed: false, hidden: [], table: false }),
	update: {
		PointedAt: ($, { index }) => $.evolve({ active: index, keyed: false }),
		BlurredPlot: ($) => $.evolve({ active: null, keyed: false }),
		PressedKey: ($, { key }) => {
			const n = $.props.axes.length
			if (n === 0) return $.model
			const at = $.model.active
			// physical arrows: the spokes go clockwise on screen in every direction of text, so Right or Down
			// goes round clockwise and Left or Up back
			const next = key === "Home" ? 0
				: key === "End" ? n - 1
				: key === "ArrowRight" || key === "ArrowDown" ? (at === null ? 0 : (at + 1) % n)
				: key === "ArrowLeft" || key === "ArrowUp" ? (at === null ? n - 1 : (at - 1 + n) % n)
				: null
			return next === null ? $.model : $.evolve({ active: next, keyed: true })
		},
		ToggledSeries: ($, { id }) => {
			const hidden = $.model.hidden.includes(id) ? $.model.hidden.filter((x) => x !== id) : [...$.model.hidden, id]
			// one shape always stays
			return hidden.length >= $.props.series.length ? $.model : $.evolve({ hidden })
		},
		ToggledTable: ($) => $.evolve({ table: !$.model.table }),
	},
	view: (h, model) => {
		const props = h.props
		const base = props.id ?? "radar"
		const axes = props.axes
		const n = axes.length
		const locale = localeOf(h, props.locale)
		const all = Math.max(0, ...props.series.flatMap((s) => axes.map((a) => s.values[a.id] ?? 0)))
		const maxOf = (a: RadarAxis) => a.max ?? props.max ?? all
		const rings = Math.max(1, props.rings ?? 4)
		const shown = props.series.map((s, i) => ({ s, i })).filter(({ s }) => !model.hidden.includes(s.id))
		const fmt = (v: number) => formatValue(v, props.format, locale)
		const ring = (f: number) => axes.map((_, i) => radarPoint(i, n, f, 1)).map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ")
		const active = model.active === null ? undefined : axes[model.active]
		const rows = active === undefined ? [] : shown.map(({ s, i }) => ({ s, i, v: s.values[active.id] ?? 0 })).sort((a, b) => b.v - a.v)
		const said = active === undefined ? "" : `${active.label}: ${rows.map((r) => `${r.s.label} ${fmt(r.v)}`).join(", ")}`
		// a wedge round each spoke takes the pointer for it
		const wedge = (i: number) => {
			const a = radarPoint(i - 0.5, n, 1.25, 1)
			const b = radarPoint(i + 0.5, n, 1.25, 1)
			const c = radarPoint(i, n, 1.25, 1)
			return `M${center},${center}L${a.x.toFixed(1)},${a.y.toFixed(1)}L${c.x.toFixed(1)},${c.y.toFixed(1)}L${b.x.toFixed(1)},${b.y.toFixed(1)}Z`
		}
		return h.figure.attrs({ "aria-labelledby": `${base}-label`, ...sx(frameStyles.root) }).children(
			h.figcaption.attrs({ id: `${base}-label`, ...sx(styles.detailTitle) }).children(props.label),
			model.table
				? DataTable(h, {
					caption: props.label,
					columns: ["Measure", ...shown.map(({ s }) => s.label)],
					rows: axes.map((a) => ({ key: a.id, head: a.label, cells: shown.map(({ s }) => fmt(s.values[a.id] ?? 0)) })),
				}, true)
				: h.div.attrs(sx(styles.layout)).children(
					h.div
						.attrs({
							tabindex: n === 0 ? undefined : "0",
							role: "group",
							"aria-roledescription": t(h, "radar.radarChart"),
							"aria-label": t(h, "radar.labelUseTheArrow", { label: props.label }),
							...sx(frameStyles.plot, styles.plot),
						})
						.on("keydown", ({ key }) => (["ArrowRight", "ArrowLeft", "ArrowUp", "ArrowDown", "Home", "End"].includes(key) ? RadarChartMessage.PressedKey({ key }) : undefined), { preventDefault: true })
						.on("blur", RadarChartMessage.BlurredPlot())
						.on("pointerleave", RadarChartMessage.PointedAt({ index: null }))
						.children(
							h.svg.attrs({ direction: "ltr", viewBox: `-80 -10 ${size + 160} ${size + 20}`, "aria-hidden": "true", ...sx(styles.svg) }).children(
								Array.from({ length: rings }, (_, r) => h.polygon.key(`r${r}`).attrs({ points: ring((r + 1) / rings), ...sx(styles.ring) })),
								axes.map((a, i) => {
									const end = radarPoint(i, n, 1, 1)
									return h.line.key(`s${a.id}`).attrs({ x1: String(center), y1: String(center), x2: end.x.toFixed(1), y2: end.y.toFixed(1), ...sx(styles.spoke, model.active === i && styles.spokeOn) })
								}),
								shown.map(({ s, i }) =>
									h.polygon.key(`p${s.id}`).attrs({
										points: axes.map((a, k) => radarPoint(k, n, s.values[a.id] ?? 0, maxOf(a))).map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" "),
										...sx(slotOf(s.color, i), styles.shape, s.dashed === true && styles.shapeDashed),
									})),
								active === undefined
									? null
									: shown.map(({ s, i }) => {
										const p = radarPoint(model.active!, n, s.values[active.id] ?? 0, maxOf(active))
										return h.circle.key(`d${s.id}`).attrs({ cx: p.x.toFixed(1), cy: p.y.toFixed(1), r: "5", ...sx(slotOf(s.color, i), styles.dot) })
									}),
								axes.map((a, i) => {
									const p = radarPoint(i, n, 1.12, 1)
									const cos = Math.cos(p.angle)
									const anchor = Math.abs(cos) < 0.2 ? "middle" : cos > 0 ? "start" : "end"
									const sin = Math.sin(p.angle)
									return h.svgText.key(`l${a.id}`).attrs({ x: p.x.toFixed(1), y: (p.y + (sin > 0.5 ? 10 : sin < -0.5 ? -2 : 4)).toFixed(1), "text-anchor": anchor, ...sx(styles.axisLabel, model.active === i && styles.axisLabelOn) }).children(a.label)
								}),
								axes.map((a, i) => h.path.key(`h${a.id}`).attrs({ d: wedge(i), ...sx(styles.hit) }).on("pointerenter", RadarChartMessage.PointedAt({ index: i }))),
							),
						),
					h.div.attrs(sx(styles.detail)).children(
						h.p.attrs({ "aria-hidden": "true", ...sx(styles.detailTitle) }).children(active === undefined ? "" : active.label),
						active === undefined
							? h.p.attrs(sx(styles.hint)).children(t(h, "radar.pointAtAMeasure"))
							: h.ul.attrs({ "aria-hidden": "true", ...sx(styles.rows) }).children(
								rows.map(({ s, i, v }) =>
									h.li.key(s.id).attrs(sx(styles.row)).children(
										h.span.attrs(sx(slotOf(s.color, i), styles.key)),
										h.span.attrs(sx(styles.name)).children(s.label),
										h.span.attrs(sx(styles.value)).children(fmt(v)),
									)),
							),
					),
					model.keyed ? Announce(h, said) : null,
				),
			h.div.attrs(sx(styles.foot)).children(
				Legend(h, {
					label: t(h, "radar.shapes"),
					entries: props.series.map((s, i) => ({ id: s.id, label: s.label, color: s.color, index: i, shape: s.dashed === true ? "dashed" : "box", hidden: model.hidden.includes(s.id) })),
					toggle: props.series.length > 1 ? (id) => RadarChartMessage.ToggledSeries({ id }) : undefined,
				}),
				h.button.attrs({ type: "button", "aria-pressed": model.table ? "true" : "false", ...sx(frameStyles.tableToggle) }).on("click", RadarChartMessage.ToggledTable()).children(model.table ? t(h, "radar.showAsChart") : t(h, "radar.showAsTable")),
			),
		)
	},
})
