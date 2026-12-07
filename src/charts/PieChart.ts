import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { sx } from "../Sx.ts"
import { color, font, motion, space } from "../tokens.stylex.ts"
import { ChartDatum, ChartFormat, ChartStatus } from "./Data.ts"
import { formatShort, formatValue } from "./Format.ts"
import { series } from "./chart.stylex.ts"
import { Announce, ChartState, DataTable, frameStyles, Legend, type LegendEntry, navigationKeys, slotOf, stepFor } from "./Frame.ts"
import { round } from "./Scale.ts"
import { labels, localeOf, localeSource } from "../Locale.ts"
import { pieChartLabels } from "../locale/en/pieChart.ts"
import { EnterNew } from "../Motion.ts"

const { t } = labels(pieChartLabels)

// Donut Chart: shares of one total as a donut, the total in the middle. Hover, tap or arrow to a slice and
// the middle reads it instead: its value and its share. Past eight slices, the smallest fold into
// "Other", since a ninth color can't be told apart. Compare close values with bars instead.
//
//   PieChart(h, { props: { label: "Customers by plan", data, center: "customers" }, onEmit: { … } })

export const PieChartProps = Schema.Struct({
	label: Schema.String,
	data: Schema.Array(ChartDatum),
	format: Schema.optional(ChartFormat),
	/** what the total counts, under it in the middle: "customers" */
	center: Schema.optional(Schema.String),
	/** false draws a full pie, without a hole or the total */
	donut: Schema.optional(Schema.Boolean),
	/** the chart's largest size in pixels; it shrinks with its container. 200 by default */
	size: Schema.optional(Schema.Number),
	/** slice ids to hide. Leave it out and the chart keeps track itself */
	hidden: Schema.optional(Schema.Array(Schema.String)),
	tableToggle: Schema.optional(Schema.Boolean),
	status: Schema.optional(ChartStatus),
	error: Schema.optional(Schema.String),
	empty: Schema.optional(Schema.String),
	locale: Schema.optional(Schema.String),
})
export type PieChartProps = typeof PieChartProps.Type

const PieChartMessage = UiSchema.TaggedEnum({
	HoveredSlice: { id: Schema.String, x: Schema.Number, y: Schema.Number },
	LeftChart: {},
	PressedKey: { key: Schema.String },
	ClickedSlice: { id: Schema.String },
	BlurredChart: {},
	ClickedLegend: { id: Schema.String },
	ClickedShowAll: {},
	ClickedTableToggle: {},
	ClickedRetry: {},
})

export const PieChartEvents = UiSchema.TaggedEnum({
	Highlighted: { id: Schema.NullOr(Schema.String) },
	RequestedSelect: { id: Schema.String },
	RequestedToggle: { id: Schema.String, hidden: Schema.Boolean },
	RequestedRetry: {},
})
export type PieChartEvents = typeof PieChartEvents.Type

const PieChartModel = Schema.Struct({
	active: Schema.NullOr(Schema.String),
	keyboard: Schema.Boolean,
	pointer: Schema.String,
	hidden: Schema.Array(Schema.String),
	table: Schema.Boolean,
})

const most = 8

/** The slices to draw: up to eight, the smallest past seven folded into Other. Negative values count as none. */
export const pieSlices = (data: ReadonlyArray<ChartDatum>): ReadonlyArray<ChartDatum & { readonly index: number }> => {
	const clean = data.map((d, index) => ({ ...d, value: Math.max(0, d.value), index }))
	if (clean.length <= most) return clean
	const ranked = [...clean].sort((a, b) => b.value - a.value)
	const kept = new Set(ranked.slice(0, most - 1).map((d) => d.id))
	const other = ranked.slice(most - 1).reduce((sum, d) => sum + d.value, 0)
	return [...clean.filter((d) => kept.has(d.id)), { id: "other", label: "Other", value: other, color: "quiet", index: most - 1 }]
}

const arc = (cx: number, cy: number, r: number, inner: number, a0: number, a1: number): string => {
	const sweep = a1 - a0
	if (sweep >= Math.PI * 2 - 1e-6) {
		// a whole ring: two halves, since one arc can't start and end at the same point
		const mid = a0 + Math.PI
		return `${arc(cx, cy, r, inner, a0, mid)}${arc(cx, cy, r, inner, mid, a1)}`
	}
	const large = sweep > Math.PI ? 1 : 0
	const p = (radius: number, a: number) => `${round(cx + radius * Math.sin(a))},${round(cy - radius * Math.cos(a))}`
	return inner > 0
		? `M${p(r, a0)}A${r},${r} 0 ${large} 1 ${p(r, a1)}L${p(inner, a1)}A${inner},${inner} 0 ${large} 0 ${p(inner, a0)}Z`
		: `M${cx},${cy}L${p(r, a0)}A${r},${r} 0 ${large} 1 ${p(r, a1)}Z`
}

const styles = stylex.create({
	body: {
		display: "grid",
		gridTemplateColumns: { default: "minmax(0, 1fr)", "@container (min-width: 420px)": "auto minmax(0, 1fr)" },
		alignItems: "center",
		// the legend takes the full track so long names shorten instead of widening the chart
		justifyItems: "stretch",
		gap: { default: space.lg, "@container (min-width: 420px)": space.xxl },
	},
	figure: { position: "relative", justifySelf: { default: "center", "@container (min-width: 420px)": "start" }, aspectRatio: "1", outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` }, outlineOffset: 4, borderRadius: "50%", touchAction: "manipulation", WebkitTapHighlightColor: "transparent" },
	size: (size: string) => ({ inlineSize: size, maxInlineSize: "100%" }),
	svg: { display: "block", inlineSize: "100%", blockSize: "100%", overflow: "visible" },
	slice: {
		fill: series.color,
		stroke: color.panel,
		strokeWidth: 2,
		strokeLinejoin: "round",
		cursor: "pointer",
		transformOrigin: "50% 50%",
		transformBox: "view-box",
		transitionProperty: "opacity, transform",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.easeOut,
	},
	lift: { transform: { default: "scale(1.035)", "@media (prefers-reduced-motion: reduce)": "none" } },
	dim: { opacity: 0.4 },
	center: {
		position: "absolute",
		inset: "22%",
		display: "grid",
		placeContent: "center",
		justifyItems: "center",
		gap: 2,
		textAlign: "center",
		pointerEvents: "none",
		minWidth: 0,
	},
	value: { fontSize: font.xl, fontWeight: 600, letterSpacing: "-0.02em", lineHeight: 1.1, color: color.fg, whiteSpace: "nowrap" },
	caption: { fontSize: font.xs, color: color.muted, maxInlineSize: "100%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	legend: { flexDirection: { default: "row", "@container (min-width: 420px)": "column" }, alignItems: { default: "center", "@container (min-width: 420px)": "stretch" }, justifyContent: "center" },
})

const hiddenOf = (props: PieChartProps, model: typeof PieChartModel.Type) => props.hidden ?? model.hidden

export const PieChart = Html.component({
	name: "PieChart",
	props: PieChartProps,
	model: PieChartModel,
	message: PieChartMessage,
	events: PieChartEvents,
	reads: { locale: localeSource },
	restore: (model) => ({ ...model, active: null, keyboard: false }),
}).make({
	init: () => ({ active: null, keyboard: false, pointer: "", hidden: [], table: false }),
	update: {
		HoveredSlice: ($, { id, x, y }) =>
			// a resting pointer reported again as the page changes under it is not a new hover
			($.model.keyboard && $.model.pointer === `${x},${y}`) || $.model.active === id ? $.model : $.evolve({ active: id, keyboard: false, pointer: `${x},${y}` }).emit(PieChartEvents.Highlighted({ id })),
		LeftChart: ($) => ($.model.active === null || $.model.keyboard ? $.model : $.evolve({ active: null }).emit(PieChartEvents.Highlighted({ id: null }))),
		BlurredChart: ($) => ($.model.active === null ? $.model : $.evolve({ active: null, keyboard: false }).emit(PieChartEvents.Highlighted({ id: null }))),
		PressedKey: ($, { key }) => {
			const shown = pieSlices($.props.data).filter((d) => !hiddenOf($.props, $.model).includes(d.id) && d.value > 0)
			if (key === "Escape") return $.model.active === null ? $.model : $.evolve({ active: null, keyboard: false }).emit(PieChartEvents.Highlighted({ id: null }))
			if (key === "Enter" || key === " ") return $.model.active === null ? $.model : $.emit(PieChartEvents.RequestedSelect({ id: $.model.active }))
			const at = shown.findIndex((d) => d.id === $.model.active)
			// physical arrows: slices run clockwise in every direction, and Right turns the way they are drawn
			const step = stepFor(key === "ArrowDown" ? "ArrowRight" : key === "ArrowUp" ? "ArrowLeft" : key, at < 0 ? null : at, shown.length)
			const next = step === undefined ? undefined : shown[step]
			return next === undefined ? $.model : $.evolve({ active: next.id, keyboard: true }).emit(PieChartEvents.Highlighted({ id: next.id }))
		},
		ClickedSlice: ($, { id }) => $.emit(PieChartEvents.RequestedSelect({ id })),
		ClickedLegend: ($, { id }) => {
			const hidden = hiddenOf($.props, $.model)
			const hide = !hidden.includes(id)
			const event = PieChartEvents.RequestedToggle({ id, hidden: hide })
			return $.props.hidden !== undefined ? $.emit(event) : $.evolve({ hidden: hide ? [...hidden, id] : hidden.filter((h) => h !== id), active: null }).emit(event)
		},
		ClickedShowAll: ($) => {
			const hidden = hiddenOf($.props, $.model)
			return hidden.reduce((step, id) => step.emit(PieChartEvents.RequestedToggle({ id, hidden: false })), $.props.hidden !== undefined ? $.evolve({}) : $.evolve({ hidden: [] }))
		},
		ClickedTableToggle: ($) => $.evolve({ table: (t) => !t, active: null }),
		ClickedRetry: ($) => $.emit(PieChartEvents.RequestedRetry()),
	},
	view: (h, model) => {
		const props = h.props
		const hidden = hiddenOf(props, model)
		const slices = pieSlices(props.data)
		const shown = slices.filter((d) => !hidden.includes(d.id))
		const total = shown.reduce((sum, d) => sum + d.value, 0)
		const all = slices.reduce((sum, d) => sum + d.value, 0)
		const size = props.size ?? 200
		const status = props.status ?? "ready"
		const locale = localeOf(h, props.locale)
		const share = (v: number) => formatValue(total === 0 ? 0 : v / total, { style: "percent", digits: v / total < 0.01 ? 1 : 0 }, locale)
		const state = ChartState(h, {
			status,
			height: size,
			empty: all === 0,
			emptyText: props.empty ?? t(h, "pieChart.nothingToShowYet"),
			error: props.error,
			retry: PieChartMessage.ClickedRetry(),
			allHidden: all > 0 && total === 0 ? PieChartMessage.ClickedShowAll() : undefined,
		})
		const entries: ReadonlyArray<LegendEntry> = slices.map((d) => ({
			id: d.id, label: d.label, color: d.color, index: d.index, shape: "box", hidden: hidden.includes(d.id),
			value: hidden.includes(d.id) ? undefined : share(d.value),
		}))
		const legend = Legend(h, { label: t(h, "pieChart.labelSlices", { label: props.label }), entries, toggle: (id) => PieChartMessage.ClickedLegend({ id }), style: styles.legend })
		const toggle = props.tableToggle !== false && state === undefined && h.button
			.attrs({ type: "button", "aria-pressed": `${model.table}`, ...sx(frameStyles.tableToggle) })
			.on("click", PieChartMessage.ClickedTableToggle())
			.children(model.table ? t(h, "pieChart.viewAsChart") : t(h, "pieChart.viewAsTable"))
		const table = {
			caption: `${props.label}.`,
			columns: ["Slice", "Value", "Share"],
			rows: props.data.map((d) => ({ key: d.id, head: d.label, cells: [formatValue(d.value, props.format, locale), formatValue(all === 0 ? 0 : d.value / all, { style: "percent" }, locale)] })),
		}
		if (state !== undefined) return h.figure.attrs({ "aria-label": props.label, ...sx(frameStyles.root) }).children(state)
		if (model.table) return h.figure.attrs({ "aria-label": props.label, ...sx(frameStyles.root) }).children(h.div.attrs(sx(frameStyles.top)).children(h.span, toggle), DataTable(h, table, true))

		const donut = props.donut !== false
		const r = 100
		const inner = donut ? 64 : 0
		let angle = 0
		const active = shown.find((d) => d.id === model.active)
		const paths = shown.map((d) => {
			const sweep = total === 0 ? 0 : (d.value / total) * Math.PI * 2
			const a0 = angle
			angle += sweep
			if (sweep === 0) return false
			return h.path.key(d.id)
				.attrs({ d: arc(r, r, r, inner, a0, a0 + sweep), ...sx(slotOf(d.color, d.index), styles.slice, model.active === d.id && styles.lift, active !== undefined && model.active !== d.id && styles.dim) })
				.on("pointermove", ({ x, y }) => PieChartMessage.HoveredSlice({ id: d.id, x, y }))
				.on("pointerdown", ({ x, y }) => PieChartMessage.HoveredSlice({ id: d.id, x, y }))
				.on("click", PieChartMessage.ClickedSlice({ id: d.id }))
		})
		const reading = active === undefined ? undefined : `${active.label}: ${formatValue(active.value, props.format, locale)}, ${share(active.value)} of ${formatValue(total, props.format, locale)}.`
		const center = active === undefined
			? [h.span.key("v").attrs(sx(styles.value)).children(formatShort(total, props.format, locale)), h.span.key("c").attrs(sx(styles.caption)).children(props.center ?? t(h, "pieChart.total"))]
			: [h.span.key("v").attrs(sx(styles.value)).children(formatShort(active.value, props.format, locale)), h.span.key("c").attrs(sx(styles.caption)).children(`${active.label} · ${share(active.value)}`)]
		return h.figure.attrs({ "aria-label": props.label, "aria-busy": `${status === "refreshing"}`, ...sx(frameStyles.root) }).children(
			h.div.attrs(sx(frameStyles.top)).children(h.span, toggle),
			h.div.attrs(sx(styles.body, status === "refreshing" && frameStyles.busy)).children(
				h.div
					.attrs({
						tabindex: "0",
						role: "application",
						"aria-roledescription": t(h, "pieChart.donutChart"),
						"aria-label": t(h, "pieChart.labelTotalFormatvalueUse", { label: props.label, formatValue: formatValue(total, props.format, locale) }),
						...sx(styles.figure, styles.size(`${size}px`)),
					})
					.on("keydown", ({ key }) => (navigationKeys.has(key) || key === "Enter" || key === " " || (key === "Escape" && model.active !== null) ? PieChartMessage.PressedKey({ key }) : undefined), { preventDefault: true })
					.on("pointerleave", PieChartMessage.LeftChart())
					.on("blur", PieChartMessage.BlurredChart())
					.children(
						h.svg.attrs({ viewBox: "-6 -6 212 212", "aria-hidden": "true", ...sx(styles.svg, frameStyles.enterFade) }).onMount(EnterNew({ key: "" })).children(...paths),
						donut && h.div.attrs({ "aria-hidden": "true", ...sx(styles.center) }).children(...center),
					),
				legend,
			),
			Announce(h, model.keyboard && reading !== undefined ? reading : ""),
			DataTable(h, table, false),
		)
	},
})
