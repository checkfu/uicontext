import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { sx, visuallyHidden } from "../Sx.ts"
import { color, corner, density, font, leading, motion, space, stroke, weight, family } from "../tokens.stylex.ts"
import { series } from "./chart.stylex.ts"
import { ChartColor, ChartFormat } from "./Data.ts"
import { formatValue } from "./Format.ts"
import { slotOf } from "./Frame.ts"
import { labels, localeOf, localeSource } from "../Locale.ts"
import { sankeyLabels } from "../locale/en/sankey.ts"

const { t } = labels(sankeyLabels)

// SankeyChart: where things go from one stage to the next, as bands as wide as how many went: visits
// from each source to signup and on to paid, a budget from income to spending, tickets from channel to
// team to outcome. Each stage is a column of bars; point at or focus a bar and its flows stand out
// with a line that says how many and what share. Each bar is a button, in reading order, and Show
// as table lists every flow, so the numbers read the same to everyone.
//
//   SankeyChart(h, { props: { label: "Trial signups, October", nodes, links },
//     onEmit: { RequestedOpen: ({ id }) => Msg.Opened({ id }) } })
//
// `sankeyLayout` places the bars and bands, and works alone.

export const SankeyNode = /* @__PURE__ */ Schema.Struct({ id: Schema.String, label: Schema.String, color: Schema.optional(ChartColor) })
export type SankeyNode = typeof SankeyNode.Type

export const SankeyLink = /* @__PURE__ */ Schema.Struct({ from: Schema.String, to: Schema.String, value: Schema.Number })
export type SankeyLink = typeof SankeyLink.Type

export interface PlacedNode {
	readonly node: SankeyNode
	readonly column: number
	readonly value: number
	/** as fractions of the chart's height, 0 to 1 */
	readonly y0: number
	readonly y1: number
	readonly index: number
}

export interface PlacedLink {
	readonly link: SankeyLink
	/** where the band leaves its source and reaches its target, as fractions of the height */
	readonly sy0: number
	readonly sy1: number
	readonly ty0: number
	readonly ty1: number
}

/**
 * Columns, bars and bands for a flow: a node's column is the longest way to it from a source, its bar
 * as tall as the more of what comes in and what goes out, and every column is drawn to one scale.
 * Links that would loop back are left out.
 */
export const sankeyLayout = (nodes: ReadonlyArray<SankeyNode>, links: ReadonlyArray<SankeyLink>, gap = 0.04) => {
	const ids = new Set(nodes.map((n) => n.id))
	const column = new Map(nodes.map((n) => [n.id, 0]))
	// a walk from each node in order: a link back to a node still on the way is a loop, and is left out
	const usable = links.filter((l) => ids.has(l.from) && ids.has(l.to) && l.value > 0 && l.from !== l.to)
	const good: Array<SankeyLink> = []
	const state = new Map<string, "on" | "done">()
	const finished: Array<string> = []
	const visit = (id: string) => {
		state.set(id, "on")
		for (const l of usable) {
			if (l.from !== id) continue
			const s = state.get(l.to)
			if (s === "on") continue
			good.push(l)
			if (s === undefined) visit(l.to)
		}
		state.set(id, "done")
		finished.push(id)
	}
	for (const n of nodes) if (!state.has(n.id)) visit(n.id)
	// the longest way in, in the walk's order
	for (const id of finished.reverse()) for (const l of good) if (l.from === id) column.set(l.to, Math.max(column.get(l.to)!, column.get(id)! + 1))
	const inOf = (id: string) => good.filter((l) => l.to === id).reduce((n, l) => n + l.value, 0)
	const outOf = (id: string) => good.filter((l) => l.from === id).reduce((n, l) => n + l.value, 0)
	const columns = Math.max(0, ...column.values()) + 1
	const byColumn = Array.from({ length: columns }, (_, c) => nodes.filter((n) => column.get(n.id) === c))
	const valueOf = (id: string) => Math.max(inOf(id), outOf(id))
	// one scale for every column, so a band is as wide at both ends
	const scale = Math.min(...byColumn.filter((c) => c.length > 0).map((c) => (1 - gap * (c.length - 1)) / Math.max(1e-9, c.reduce((n, x) => n + valueOf(x.id), 0))))
	const placed = new Map<string, PlacedNode>()
	for (const [c, list] of byColumn.entries()) {
		const height = list.reduce((n, x) => n + valueOf(x.id) * scale, 0) + gap * (list.length - 1)
		let y = (1 - height) / 2
		for (const n of list) {
			const v = valueOf(n.id)
			placed.set(n.id, { node: n, column: c, value: v, y0: y, y1: y + v * scale, index: nodes.indexOf(n) })
			y += v * scale + gap
		}
	}
	const out = new Map<string, number>()
	const into = new Map<string, number>()
	const order = (a: SankeyLink, b: SankeyLink, key: "from" | "to") => placed.get(a[key])!.y0 - placed.get(b[key])!.y0
	const bands: Array<PlacedLink> = []
	// bands leave a bar in the order of where they go, and reach one in the order they came from
	const sorted = [...good].sort((a, b) => placed.get(a.from)!.y0 - placed.get(b.from)!.y0 || order(a, b, "to"))
	const enterOrder = [...good].sort((a, b) => placed.get(a.to)!.y0 - placed.get(b.to)!.y0 || order(a, b, "from"))
	const enter = new Map<SankeyLink, number>()
	for (const l of enterOrder) {
		const t = placed.get(l.to)!
		const at = into.get(l.to) ?? t.y0
		enter.set(l, at)
		into.set(l.to, at + l.value * scale)
	}
	for (const l of sorted) {
		const s = placed.get(l.from)!
		const at = out.get(l.from) ?? s.y0
		out.set(l.from, at + l.value * scale)
		const ty0 = enter.get(l)!
		bands.push({ link: l, sy0: at, sy1: at + l.value * scale, ty0, ty1: ty0 + l.value * scale })
	}
	return { columns, nodes: [...placed.values()], links: bands, inOf, outOf }
}

export const SankeyChartProps = /* @__PURE__ */ Schema.Struct({
	/** What flows: "Trial signups, October". */
	label: Schema.String,
	nodes: Schema.Array(SankeyNode),
	links: Schema.Array(SankeyLink),
	format: Schema.optional(ChartFormat),
	/** Pixels; 360 by default. */
	height: Schema.optional(Schema.Number),
	/** Names each column under the chart: "Source", "Trial", "Plan". */
	stages: Schema.optional(Schema.Array(Schema.String)),
	/** Starts the ids inside it, unique on the page; "sankey" by default. */
	id: Schema.optional(Schema.String),
	locale: Schema.optional(Schema.String),
})
export type SankeyChartProps = typeof SankeyChartProps.Type

export const SankeyChartEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** A bar was pressed. */
	RequestedOpen: { id: Schema.String },
})

const SankeyChartMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	PointedAt: { id: Schema.NullOr(Schema.String) },
	PressedNode: { id: Schema.String },
	ToggledTable: {},
})

// the drawing is 1000 wide, stretched to the box; bars are this wide in it
const W = 1000
const BAR = 14

const styles = stylex.create({
	root: { display: "grid", gap: space.md, margin: 0, minInlineSize: 0, fontFamily: family.sans, color: color.fg },
	plot: { position: "relative", minInlineSize: "34rem" },
	scroll: { overflowX: "auto", overscrollBehavior: "contain" },
	height: (h: string) => ({ blockSize: h }),
	svg: { position: "absolute", inset: 0, inlineSize: "100%", blockSize: "100%", overflow: "visible", transform: { default: "none", ":dir(rtl)": "scaleX(-1)" } },
	band: {
		fill: series.color,
		fillOpacity: 0.28,
		transitionProperty: "fill-opacity",
		transitionDuration: motion.fast,
	},
	bandOn: { fillOpacity: 0.55 },
	bandOff: { fillOpacity: 0.08 },
	bar: { fill: series.color },
	barOff: { fillOpacity: 0.35 },
	// the buttons sit over the bars, with their labels beside them
	node: {
		position: "absolute",
		display: "flex",
		alignItems: "center",
		margin: 0,
		padding: 0,
		borderWidth: 0,
		backgroundColor: "transparent",
		color: color.fg,
		fontFamily: "inherit",
		cursor: "pointer",
		borderRadius: corner.tag,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
	},
	place: (start: string, top: string, height: string) => ({ insetInlineStart: start, insetBlockStart: top, blockSize: height, inlineSize: `calc(${BAR / W} * 100%)` }),
	hit: {
		flexShrink: 0,
		inlineSize: "100%",
		minInlineSize: 18,
		blockSize: "100%",
		minBlockSize: 18,
	},
	labelAfter: { position: "absolute", insetInlineStart: "100%", paddingInlineStart: space.xs },
	labelBefore: { position: "absolute", insetInlineEnd: "100%", paddingInlineEnd: space.xs, textAlign: "end" },
	label: { display: "grid", whiteSpace: "nowrap", fontSize: font.xs, lineHeight: leading.title, pointerEvents: "none" },
	labelName: { fontWeight: weight.semibold },
	labelValue: { color: color.muted, fontVariantNumeric: "tabular-nums" },
	stages: { display: "flex", justifyContent: "space-between", fontSize: font.xs, color: color.muted, minInlineSize: "34rem" },
	foot: { display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: space.md },
	said: { margin: 0, minBlockSize: "1.4em", fontSize: font.sm, color: color.fg, unicodeBidi: "plaintext" },
	toggle: {
		minBlockSize: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": 44 },
		paddingInline: space.sm,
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
	},
	table: { inlineSize: "100%", borderCollapse: "collapse", fontSize: font.sm },
	th: { paddingBlock: space.xs, paddingInline: space.sm, borderBlockEndWidth: stroke.hairline, borderBlockEndStyle: "solid", borderBlockEndColor: color.line, fontSize: font.xs, fontWeight: weight.medium, color: color.muted, textAlign: "start" },
	td: { paddingBlock: space.xs, paddingInline: space.sm, borderBlockEndWidth: stroke.hairline, borderBlockEndStyle: "solid", borderBlockEndColor: color.line },
	num: { textAlign: "end", fontVariantNumeric: "tabular-nums" },
})

const pct = (n: number) => `${Math.round(n * 100000) / 1000}%`

/** Flows between stages as bands between bars, with the flows of the bar pointed at drawn out and a table of every flow. */
export const SankeyChart = /* @__PURE__ */ Html.component({
	name: "SankeyChart",
	props: SankeyChartProps,
	model: Schema.Struct({ active: Schema.NullOr(Schema.String), table: Schema.Boolean }),
	message: SankeyChartMessage,
	events: SankeyChartEvents,
	reads: { locale: localeSource },
}).make({
	init: () => ({ active: null, table: false }),
	update: {
		PointedAt: ($, { id }) => $.evolve({ active: id }),
		PressedNode: ($, { id }) => $.evolve({ active: id }).emit(SankeyChartEvents.RequestedOpen({ id })),
		ToggledTable: ($) => $.evolve({ table: !$.model.table }),
	},
	view: (h, model) => {
		const props = h.props
		const base = props.id ?? "sankey"
		const layout = sankeyLayout(props.nodes, props.links)
		const fmt = (n: number) => formatValue(n, props.format, localeOf(h, props.locale))
		const share = (n: number, of: number) => formatValue(of <= 0 ? 0 : n / of, { style: "percent", digits: 0 }, localeOf(h, props.locale))
		const x = (column: number) => (layout.columns <= 1 ? 0 : (column / (layout.columns - 1)) * (W - BAR))
		const placed = new Map(layout.nodes.map((p) => [p.node.id, p]))
		const active = model.active === null ? undefined : placed.get(model.active)
		const touches = (l: SankeyLink) => active !== undefined && (l.from === active.node.id || l.to === active.node.id)
		const height = props.height ?? 360
		const said = (() => {
			if (active === undefined) return ""
			const inn = layout.inOf(active.node.id)
			const out = layout.outOf(active.node.id)
			const goes = layout.links.filter((b) => b.link.from === active.node.id).map((b) => `${placed.get(b.link.to)?.node.label} ${share(b.link.value, out)}`)
			return [
				`${active.node.label}: ${fmt(active.value)}`,
				inn > 0 && out > 0 && out < inn ? `${share(inn - out, inn)} stop here` : null,
				goes.length > 0 ? `on to ${goes.join(", ")}` : null,
			].filter((s) => s !== null).join(" · ")
		})()
		return h.figure.attrs({ "aria-labelledby": `${base}-label`, ...sx(styles.root) }).children(
			h.figcaption.attrs({ id: `${base}-label`, ...sx(visuallyHidden) }).children(props.label),
			h.div.attrs(sx(styles.scroll)).children(
				h.div.attrs({ ...sx(styles.plot, styles.height(`${height}px`)) }).on("pointerleave", SankeyChartMessage.PointedAt({ id: null })).children(
					h.svg.attrs({ viewBox: `0 0 ${W} ${height}`, preserveAspectRatio: "none", "aria-hidden": "true", ...sx(styles.svg) }).children(
						layout.links.map((b) => {
							const s = placed.get(b.link.from)!
							const t = placed.get(b.link.to)!
							const x0 = x(s.column) + BAR
							const x1 = x(t.column)
							const mid = (x0 + x1) / 2
							const [a, c, d, e] = [b.sy0 * height, b.sy1 * height, b.ty0 * height, b.ty1 * height]
							return h.path.key(`${b.link.from}>${b.link.to}`).attrs({
								d: `M${x0},${a} C${mid},${a} ${mid},${d} ${x1},${d} L${x1},${e} C${mid},${e} ${mid},${c} ${x0},${c} Z`,
								...sx(slotOf(s.node.color, s.index), styles.band, active !== undefined && (touches(b.link) ? styles.bandOn : styles.bandOff)),
							})
						}),
						layout.nodes.map((p) =>
							h.rect.key(p.node.id).attrs({
								x: String(x(p.column)),
								y: String(p.y0 * height),
								width: String(BAR),
								height: String(Math.max(1, (p.y1 - p.y0) * height)),
								...sx(slotOf(p.node.color, p.index), styles.bar, active !== undefined && active.node.id !== p.node.id && !layout.links.some((b) => touches(b.link) && (b.link.from === p.node.id || b.link.to === p.node.id)) && styles.barOff),
							})),
					),
					// in reading order: by column, then down
					[...layout.nodes].sort((a, b) => a.column - b.column || a.y0 - b.y0).map((p) => {
						const last = p.column === layout.columns - 1 && layout.columns > 1
						return h.button
							.key(p.node.id)
							.attrs({
								type: "button",
								"aria-describedby": model.active === p.node.id ? `${base}-said` : undefined,
								"data-small-target": "a bar's height is its value",
								...sx(styles.node, styles.place(pct(x(p.column) / W), pct(p.y0), pct(p.y1 - p.y0))),
							})
							.on("pointerenter", SankeyChartMessage.PointedAt({ id: p.node.id }))
							.on("focus", SankeyChartMessage.PointedAt({ id: p.node.id }))
							.on("click", SankeyChartMessage.PressedNode({ id: p.node.id }))
							.children(
								h.span.attrs(sx(styles.hit)),
								h.span.attrs(sx(styles.label, last ? styles.labelBefore : styles.labelAfter)).children(
									h.span.attrs(sx(styles.labelName)).children(p.node.label),
									h.span.attrs(sx(styles.labelValue)).children(fmt(p.value)),
								),
							)
					}),
				),
				props.stages === undefined ? null : h.div.attrs({ "aria-hidden": "true", ...sx(styles.stages) }).children(props.stages.map((s, i) => h.span.key(`s${i}`).children(s))),
			),
			h.div.attrs(sx(styles.foot)).children(
				h.p.attrs({ id: `${base}-said`, "aria-live": "polite", ...sx(styles.said) }).children(said),
				h.button
					.attrs({ type: "button", "aria-expanded": model.table ? "true" : "false", "aria-controls": `${base}-table`, ...sx(styles.toggle) })
					.on("click", SankeyChartMessage.ToggledTable())
					.children(model.table ? t(h, "sankey.hideTable") : t(h, "sankey.showAsTable")),
			),
			model.table
				? h.table.attrs({ id: `${base}-table`, ...sx(styles.table) }).children(
					h.caption.attrs(sx(visuallyHidden)).children(t(h, "sankey.labelEveryFlow", { label: props.label })),
					h.thead.children(
						h.tr.children(
							h.th.attrs({ scope: "col", ...sx(styles.th) }).children(t(h, "sankey.from")),
							h.th.attrs({ scope: "col", ...sx(styles.th) }).children(t(h, "sankey.to")),
							h.th.attrs({ scope: "col", ...sx(styles.th, styles.num) }).children(t(h, "sankey.amount")),
							h.th.attrs({ scope: "col", ...sx(styles.th, styles.num) }).children(t(h, "sankey.shareOfFrom")),
						),
					),
					h.tbody.children(
						layout.links.map((b) =>
							h.tr.key(`${b.link.from}>${b.link.to}`).children(
								h.td.attrs(sx(styles.td)).children(placed.get(b.link.from)?.node.label ?? b.link.from),
								h.td.attrs(sx(styles.td)).children(placed.get(b.link.to)?.node.label ?? b.link.to),
								h.td.attrs(sx(styles.td, styles.num)).children(fmt(b.link.value)),
								h.td.attrs(sx(styles.td, styles.num)).children(share(b.link.value, layout.outOf(b.link.from))),
							)),
					),
				)
				: null,
		)
	},
})
