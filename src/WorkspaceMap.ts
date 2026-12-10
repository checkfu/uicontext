import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { connectionsOf, type MapItem, type MapTone, neighbourhood, placeMap } from "./domain/WorkspaceMap.ts"
import { labels } from "./Locale.ts"
import { workspaceMapLabels } from "./locale/en/workspaceMap.ts"
import { sx } from "./Sx.ts"
import { color, corner, font, motion, space, tracking, weight, stroke } from "./tokens.stylex.ts"
import { WorkspaceMapEvents, WorkspaceMapLogic, WorkspaceMapMessage, WorkspaceMapProps } from "./WorkspaceMap.core.ts"

// A workspace map: its parts in columns, the lines between them read from what runs. Point at a part
// or tab to it and what it connects to lights up, its lines say what they do, and the rest fades. Each part links where it
// opens. Where the map doesn't fit (under 720px of room) it reads as a list: each part with what it
// connects to, in words.
//
//   WorkspaceMap(h, { props: { label: "Workspace map", kinds, links,
//     columns: [{ label: "Forms", items: forms }, { label: "Workflows", items: flows }, { label: "Apps", items: apps }] } })

export { WorkspaceMapEvents, WorkspaceMapProps }

const { t } = labels(workspaceMapLabels)

const toneColor: Readonly<Record<MapTone, string>> = {
	neutral: color.lineStrong,
	info: color.info,
	agent: color.agent,
	success: color.success,
	warning: color.warning,
}

const styles = stylex.create({
	root: { display: "grid", gap: space.md, minWidth: 0, containerType: "inline-size" },
	wide: { display: { default: "grid", "@container (max-width: 719px)": "none" }, gap: space.md, minWidth: 0 },
	narrow: { display: { default: "none", "@container (max-width: 719px)": "grid" }, gap: space.lg, minWidth: 0 },
	scroller: { overflowX: "auto", overscrollBehaviorX: "contain", paddingBlock: space.xs },
	canvas: { position: "relative" },
	lines: { position: "absolute", insetBlockStart: 0, insetInlineStart: 0, overflow: "visible", pointerEvents: "none" },
	column: { position: "absolute", insetBlockStart: 0, margin: 0, fontSize: font.xs, fontWeight: weight.semibold, color: color.muted, textTransform: "uppercase", letterSpacing: tracking.caps },
	line: { fill: "none", stroke: color.controlLine, strokeWidth: 1.5, transitionProperty: "opacity, stroke, fill", transitionDuration: { default: motion.base, "@media (prefers-reduced-motion: reduce)": "0ms" }, transitionTimingFunction: motion.easeOut },
	lineLit: { stroke: color.accent, strokeWidth: 2 },
	head: { fill: color.controlLine, transitionProperty: "opacity, stroke, fill", transitionDuration: { default: motion.base, "@media (prefers-reduced-motion: reduce)": "0ms" }, transitionTimingFunction: motion.easeOut },
	headLit: { fill: color.accent },
	pill: { fill: color.app, transitionProperty: "opacity, stroke, fill", transitionDuration: { default: motion.base, "@media (prefers-reduced-motion: reduce)": "0ms" }, transitionTimingFunction: motion.easeOut },
	pillText: { fill: color.muted, fontSize: font.xs, transitionProperty: "opacity, stroke, fill", transitionDuration: { default: motion.base, "@media (prefers-reduced-motion: reduce)": "0ms" }, transitionTimingFunction: motion.easeOut },
	pillTextLit: { fill: color.fg },
	dim: { opacity: 0.3 },
	item: {
		position: "absolute", boxSizing: "border-box", display: "grid", alignContent: "center", gap: space.xxs, paddingInline: space.md,
		borderWidth: 1, borderStyle: "solid", borderColor: color.line, borderInlineStartWidth: 3, borderRadius: corner.card,
		backgroundColor: { default: color.raised, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } }, color: color.fg, textDecoration: "none",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, outlineOffset: stroke.focusGap,
		transitionProperty: "opacity, background-color", transitionDuration: { default: motion.base, "@media (prefers-reduced-motion: reduce)": "0ms" }, transitionTimingFunction: motion.easeOut,
	},
	muted: { borderStyle: "dashed" },
	itemLabel: { fontSize: font.sm, fontWeight: weight.semibold, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	itemDetail: { fontSize: font.xs, color: color.muted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	legend: { display: "flex", flexWrap: "wrap", gap: space.lg, margin: 0, padding: 0, listStyle: "none", fontSize: font.xs, color: color.muted },
	legendItem: { display: "flex", alignItems: "center", gap: space.xs },
	dot: { inlineSize: 10, blockSize: 10, borderRadius: corner.pill, borderWidth: 2, borderStyle: "solid" },
	section: { display: "grid", gap: space.sm, minWidth: 0 },
	heading: { margin: 0, fontSize: font.xs, fontWeight: weight.semibold, color: color.muted, textTransform: "uppercase", letterSpacing: tracking.caps },
	list: { display: "grid", gap: space.sm, margin: 0, padding: 0, listStyle: "none", minWidth: 0 },
	card: {
		display: "grid", gap: space.xs, padding: space.md, minWidth: 0, borderWidth: 1, borderStyle: "solid", borderColor: color.line,
		borderInlineStartWidth: 3, borderRadius: corner.card, backgroundColor: color.raised,
	},
	cardLabel: { fontSize: font.sm, fontWeight: weight.semibold, color: color.fg, textDecoration: "none", overflowWrap: "anywhere" },
	links: { display: "grid", gap: space.xxs, margin: 0, paddingInlineStart: space.lg, fontSize: font.xs, color: color.muted, overflowWrap: "anywhere" },
	none: { margin: 0, fontSize: font.xs, color: color.faint },
	empty: { margin: 0, fontSize: font.sm, color: color.muted },
})

const toneStyle = stylex.create({ bar: (c: string) => ({ borderInlineStartColor: c }), dot: (c: string) => ({ borderColor: c }) })
const place = stylex.create({
	box: (x: string, y: string, w: string, hh: string) => ({ insetInlineStart: x, insetBlockStart: y, inlineSize: w, blockSize: hh }),
	size: (w: string, hh: string) => ({ inlineSize: w, blockSize: hh }),
	x: (x: string) => ({ insetInlineStart: x }),
})
const px = (n: number) => `${n}px`

export const WorkspaceMap = /* @__PURE__ */ Html.component(WorkspaceMapLogic).make({
	view: (h, model) => {
		const { label, columns, links, kinds } = h.props
		const toneOf = (kind: string) => toneColor[kinds.find((k) => k.id === kind)?.tone ?? "neutral"]
		const map = placeMap(columns, links)
		if (map.items.length === 0) return h.div.attrs(sx(styles.root)).children(h.p.attrs(sx(styles.empty)).children(t(h, "workspaceMap.empty")))
		const lit = model.focus === null ? null : neighbourhood(map.links, model.focus)
		const touches = (from: string, to: string) => model.focus !== null && (from === model.focus || to === model.focus)
		const kindOf = new Map(kinds.map((k) => [k.id, k.label]))
		const describe = (item: MapItem) =>
			[item.label, item.detail, ...connectionsOf(columns, links, item.id).map((c) => c.text)].filter((x) => x !== undefined && x !== "").join(". ")
		const itemAttrs = (item: MapItem) => ({ "aria-label": describe(item), "data-map-item": item.id, title: item.label })
		const wide = h.div.attrs(sx(styles.wide)).children(
			h.div.attrs(sx(styles.scroller)).children(
				h.div.attrs({ role: "group", "aria-label": `${label}. ${t(h, "workspaceMap.summary", { items: map.items.length, links: map.links.length })}`, ...sx(styles.canvas, place.size(px(map.width), px(map.height))) }).children(
					...map.columns.map((c) => h.p.key(`column:${c.x}`).attrs({ "aria-hidden": "true", ...sx(styles.column, place.x(px(c.x))) }).children(c.label)),
					h.svg.attrs({ "aria-hidden": "true", width: String(map.width), height: String(map.height), viewBox: `0 0 ${map.width} ${map.height}`, ...sx(styles.lines) }).children(
						// a lit line draws over the rest
						...[...map.links.filter((l) => !touches(l.from, l.to)), ...map.links.filter((l) => touches(l.from, l.to))].map((l) => {
							const on = touches(l.from, l.to)
							const off = lit !== null && !on
							const w = l.label.length * 6 + 12
							return h.g.key(l.id).attrs({ "data-map-link": l.id }).children(
								h.path.attrs({ d: l.d, ...sx(styles.line, on && styles.lineLit, off && styles.dim) }),
								h.path.attrs({ d: l.head, ...sx(styles.head, on && styles.headLit, off && styles.dim) }),
								on && h.rect.attrs({ x: String(l.labelX - w / 2), y: String(l.labelY - 8), width: String(w), height: "16", rx: "8", ...sx(styles.pill) }),
								on && h.svgText.attrs({ x: String(l.labelX), y: String(l.labelY), "text-anchor": "middle", "dominant-baseline": "central", ...sx(styles.pillText, styles.pillTextLit) }).children(l.label),
							)
						}),
					),
					...map.items.map((item) => {
						const box = { ...itemAttrs(item), ...sx(styles.item, place.box(px(item.x), px(item.y), px(item.w), px(item.h)), toneStyle.bar(toneOf(item.kind)), item.muted === true && styles.muted, lit !== null && !lit.has(item.id) && styles.dim) }
						const body = [
							h.span.attrs(sx(styles.itemLabel)).children(item.label),
							h.span.attrs(sx(styles.itemDetail)).children(item.detail ?? kindOf.get(item.kind) ?? ""),
						]
						const el = item.href === undefined
							? h.div.attrs({ ...box, tabindex: "0", role: "button" }).on("click", WorkspaceMapMessage.PressedItem({ id: item.id }))
							: h.a.attrs({ ...box, href: item.href })
						return el.key(item.id)
							.on("pointerenter", WorkspaceMapMessage.PointedItem({ id: item.id }))
							.on("pointerleave", WorkspaceMapMessage.LeftItem({ id: item.id }))
							.on("focus", WorkspaceMapMessage.PointedItem({ id: item.id }))
							.on("blur", WorkspaceMapMessage.LeftItem({ id: item.id }))
							.children(...body)
					}),
				),
			),
			h.ul.attrs({ "aria-hidden": "true", ...sx(styles.legend) }).children(
				...kinds.map((k) => h.li.key(k.id).attrs(sx(styles.legendItem)).children(h.span.attrs(sx(styles.dot, toneStyle.dot(toneColor[k.tone]))), k.label)),
			),
		)
		// under 720px: each column a section, each part a card with what it connects to
		const narrow = h.div.attrs({ role: "group", "aria-label": label, ...sx(styles.narrow) }).children(
			...columns.filter((c) => c.items.length > 0).map((c, n) =>
				h.section.key(`list:${n}:${c.label}`).attrs({ "aria-label": c.label, ...sx(styles.section) }).children(
					h.h3.attrs(sx(styles.heading)).children(c.label),
					h.ul.attrs(sx(styles.list)).children(...c.items.map((item) => {
						const said = connectionsOf(columns, links, item.id)
						return h.li.key(item.id).attrs(sx(styles.card, toneStyle.bar(toneOf(item.kind)), item.muted === true && styles.muted)).children(
							item.href === undefined
								? h.span.attrs(sx(styles.cardLabel)).children(item.label)
								: h.a.attrs({ href: item.href, ...sx(styles.cardLabel) }).children(item.label),
							h.span.attrs(sx(styles.itemDetail)).children(item.detail ?? kindOf.get(item.kind) ?? ""),
							said.length === 0
								? h.p.attrs(sx(styles.none)).children(t(h, "workspaceMap.none"))
								: h.ul.attrs(sx(styles.links)).children(...said.map((s) => h.li.key(s.id).children(s.text))),
						)
					})),
				)),
		)
		return h.div.attrs(sx(styles.root)).children(wide, narrow)
	},
})
