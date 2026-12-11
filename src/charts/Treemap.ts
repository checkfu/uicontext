import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { sx, visuallyHidden } from "../Sx.ts"
import type { Style } from "../Sx.ts"
import { color, corner, font, leading, motion, space, weight, family, stroke } from "../tokens.stylex.ts"
import { series } from "./chart.stylex.ts"
import type { ChartColor, ChartFormat } from "./Data.ts"
import { formatShort, formatValue } from "./Format.ts"
import { Legend, slotOf } from "./Frame.ts"
import { countLabel, labels, localeOf } from "../Locale.ts"
import { treemapLabels } from "../locale/en/treemap.ts"

const { t } = labels(treemapLabels)

// K-TREEMAP: how a whole splits into many parts, as tiles whose areas are their values: cloud spend
// by service, disk by folder, revenue by product. Parts can belong to groups, each its own color,
// with the groups named in a legend. Tiles too small for their name still have it, read by a screen
// reader and shown on hover or focus. The tiles are a list, largest first; with `onSelect` each is a
// button that drills in.
//
//   Treemap(h, { label: "Cloud spend, November", items, format: usd, onSelect: (id) => Msg.Opened({ id }) })

export interface TreemapItem {
	readonly id: string
	readonly label: string
	readonly value: number
	/** the group it belongs to, which sets its color */
	readonly group?: string | undefined
}

export interface TreemapGroup {
	readonly id: string
	readonly label: string
	readonly color?: ChartColor | undefined
}

export interface TreemapTile {
	readonly item: TreemapItem
	/** as fractions of the whole box, 0 to 1 */
	readonly x: number
	readonly y: number
	readonly w: number
	readonly h: number
}

const worst = (row: ReadonlyArray<number>, side: number) => {
	const sum = row.reduce((a, b) => a + b, 0)
	const max = Math.max(...row)
	const min = Math.min(...row)
	return Math.max((side * side * max) / (sum * sum), (sum * sum) / (side * side * min))
}

/**
 * Tiles for `items` in a box `ratio` times as wide as it is tall, as close to square as the values
 * allow (squarified, largest first). Positions come back as fractions of the box. Zero and negative
 * values get no tile.
 */
export const squarify = (items: ReadonlyArray<TreemapItem>, ratio = 1.6): ReadonlyArray<TreemapTile> => {
	const sorted = items.filter((i) => i.value > 0).sort((a, b) => b.value - a.value)
	const total = sorted.reduce((a, i) => a + i.value, 0)
	if (total <= 0) return []
	// lay out in a box of area `total`, ratio wide, then divide back to fractions
	const W = Math.sqrt(total * ratio)
	const H = total / W
	const tiles: Array<TreemapTile> = []
	let x = 0
	let y = 0
	let w = W
	let h = H
	let i = 0
	while (i < sorted.length) {
		const side = Math.min(w, h)
		const row: Array<TreemapItem> = [sorted[i]!]
		i++
		while (i < sorted.length && worst([...row, sorted[i]!].map((r) => r.value), side) <= worst(row.map((r) => r.value), side)) {
			row.push(sorted[i]!)
			i++
		}
		const sum = row.reduce((a, r) => a + r.value, 0)
		const thick = sum / side
		let along = 0
		for (const item of row) {
			const length = item.value / thick
			tiles.push(w >= h ? { item, x: x / W, y: (y + along) / H, w: thick / W, h: length / H } : { item, x: (x + along) / W, y: y / H, w: length / W, h: thick / H })
			along += length
		}
		if (w >= h) {
			x += thick
			w -= thick
		} else {
			y += thick
			h -= thick
		}
	}
	return tiles
}

const styles = stylex.create({
	box: {
		position: "relative",
		margin: 0,
		padding: 0,
		listStyle: "none",
		overflow: "hidden",
		borderRadius: corner.card,
	},
	height: (height: string) => ({ blockSize: height }),
	// a tile's place, as shares of the map
	place: (x: string, y: string, w: string, h: string) => ({ insetInlineStart: x, insetBlockStart: y, inlineSize: w, blockSize: h }),
	cell: {
		position: "absolute",
		boxSizing: "border-box",
		padding: 1,
	},
	tile: {
		containerType: "size",
		boxSizing: "border-box",
		display: "grid",
		alignContent: "start",
		gap: space.xxs,
		inlineSize: "100%",
		blockSize: "100%",
		margin: 0,
		paddingBlock: space.xs,
		paddingInline: space.sm,
		overflow: "hidden",
		borderWidth: 0,
		borderRadius: `calc(${corner.tag} - 2px)`,
		backgroundColor: `color-mix(in srgb, ${series.color} 32%, ${color.panel})`,
		boxShadow: `inset 0 3px 0 ${series.color}`,
		color: color.fg,
		fontFamily: "inherit",
		textAlign: "start",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: `calc(-1 * ${stroke.focusGap})`,
		transitionProperty: "filter, transform",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.easeOut,
	},
	button: {
		cursor: "pointer",
		filter: { default: null, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "brightness(1.08)" } },
		transform: { default: "none", ":active": `scale(${motion.press})` },
	},
	name: {
		display: { default: "none", "@container (min-width: 56px) and (min-height: 26px)": "block" },
		fontSize: font.xs,
		fontWeight: weight.semibold,
		lineHeight: leading.title,
		overflow: "hidden",
		textOverflow: "ellipsis",
		whiteSpace: "nowrap",
	},
	value: {
		display: { default: "none", "@container (min-width: 56px) and (min-height: 44px)": "block" },
		fontSize: font.xs,
		// muted gray falls under 4.5:1 on the tinted tiles
		color: color.fg,
		opacity: 0.85,
		fontVariantNumeric: "tabular-nums",
		whiteSpace: "nowrap",
	},
	root: { display: "grid", gap: space.md, inlineSize: "100%", margin: 0, minInlineSize: 0, fontFamily: family.sans, color: color.fg },
	foot: { display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: space.md, fontSize: font.sm, color: color.muted, fontVariantNumeric: "tabular-nums" },
})

export interface TreemapOptions<M> {
	/** what the whole is: "Cloud spend, November" */
	readonly label: string
	readonly items: ReadonlyArray<TreemapItem>
	/** the groups items belong to, in legend order; without them each item takes the next color */
	readonly groups?: ReadonlyArray<TreemapGroup> | undefined
	readonly format?: ChartFormat | undefined
	/** pixels; 320 by default */
	readonly height?: number | undefined
	/** how wide the box is for its height, for the layout; 1.6 by default. The tiles stretch to the real box. */
	readonly ratio?: number | undefined
	/** makes each tile a button */
	readonly onSelect?: ((id: string) => M) | undefined
	readonly locale?: string | undefined
	readonly style?: Style | undefined
}

const pct = (n: number) => `${Math.round(n * 10000) / 100}%`

/** A whole split into its parts as tiles sized by value. */
export const Treemap = <M>(h: Html.H<M>, options: TreemapOptions<M>) => {
	const tiles = squarify(options.items, options.ratio ?? 1.6)
	const total = options.items.reduce((a, i) => a + Math.max(0, i.value), 0)
	const groups = options.groups ?? []
	const groupIndex = (item: TreemapItem, i: number) => {
		const g = groups.findIndex((x) => x.id === item.group)
		return g === -1 ? { color: undefined, index: i } : { color: groups[g]?.color, index: g }
	}
	const order = new Map(options.items.map((item, i) => [item.id, i]))
	const read = (item: TreemapItem) => `${formatValue(item.value, options.format, localeOf(h, options.locale))}, ${formatValue(total <= 0 ? 0 : item.value / total, { style: "percent", digits: 1 }, localeOf(h, options.locale))}`
	const groupLabel = (item: TreemapItem) => groups.find((g) => g.id === item.group)?.label
	return h.figure.attrs({ "aria-label": options.label, ...sx(styles.root, options.style) }).children(
		groups.length > 0 && Legend(h, { label: t(h, "treemap.labelGroups", { label: options.label }), entries: groups.map((g, i) => ({ id: g.id, label: g.label, color: g.color, index: i, shape: "box", hidden: false })) }),
		h.ul.attrs({ "aria-label": options.label, ...sx(styles.box, styles.height(`${options.height ?? 320}px`)) }).children(
			tiles.map((tile) => {
				const { color: c, index } = groupIndex(tile.item, order.get(tile.item.id) ?? 0)
				const group = groupLabel(tile.item)
				const name = `${tile.item.label}${group === undefined ? "" : `, ${group}`}: ${read(tile.item)}`
				const inner = [
					h.span.attrs(sx(styles.name)).children(tile.item.label),
					h.span.attrs(sx(styles.value)).children(formatShort(tile.item.value, options.format, localeOf(h, options.locale))),
				]
				const onSelect = options.onSelect
				return h.li.key(tile.item.id).attrs(sx(styles.cell, slotOf(c, index), styles.place(pct(tile.x), pct(tile.y), pct(tile.w), pct(tile.h)))).children(
					onSelect === undefined
						? h.div.attrs({ title: name, ...sx(styles.tile) }).children(h.span.attrs(sx(visuallyHidden)).children(name), ...inner.map((n) => n.attrs({ "aria-hidden": "true" })))
						: h.button
								// a tile's area is its value, so a small one stays small; the keyboard reaches every one
								.attrs({ type: "button", title: name, "data-small-target": "a tile's area is its value", ...sx(styles.tile, styles.button) })
								.on("click", onSelect(tile.item.id))
								.children(h.span.attrs(sx(visuallyHidden)).children(name), ...inner.map((n) => n.attrs({ "aria-hidden": "true" }))),
				)
			}),
		),
		h.div.attrs(sx(styles.foot)).children(
			h.span.children(countLabel(h, tiles.length, "part")),
			h.span.children(t(h, "treemap.totalFormatvalue", { formatValue: formatValue(total, options.format, localeOf(h, options.locale)) })),
		),
	)
}
