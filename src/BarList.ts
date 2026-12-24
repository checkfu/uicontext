import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { formatNumber } from "./domain/Format.ts"
import { type Style, sx } from "./Sx.ts"
import { barShares, sharePercent } from "./charts/Data.ts"
import { tint } from "./tints.stylex.ts"
import { color, corner, density, font, motion, space, weight, stroke } from "./tokens.stylex.ts"
import { localeOf } from "./Locale.ts"

// BarList: ranked rows, each with a bar behind it as long as its share of the largest: top pages,
// referrers, countries, products by revenue, the events a user fires most. The label and the value
// are text, so the list reads on its own; the bar is drawing only. Largest first unless `sorted`
// is false. With `href` a row is a link to its own report; with `onSelect` it's a button, as for a
// row that filters the page by it. `columns` adds more numbers after the value, each under its
// heading, as a top-pages table has views and bounce beside visitors; in a narrow list they give way
// and the value stays.
//
//   BarList(h, { label: "Top pages", items: [{ id: "/pricing", label: "/pricing", value: 4210 }, …] })
//   BarList(h, { label: "Revenue by plan", items, format: (n) => usd.format(n), share: true })

// each bar's length, a share of the longest
const share = stylex.create({ of: (share: string) => ({ transform: `scaleX(${share})` }) })

const styles = stylex.create({
	list: { display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: space.xxs, margin: 0, padding: 0, listStyle: "none", minInlineSize: 0 },
	row: {
		position: "relative",
		display: "flex",
		alignItems: "center",
		gap: space.md,
		minBlockSize: `calc(${density.row} - 4px)`,
		paddingInline: space.sm,
		borderRadius: corner.tag,
		color: color.fg,
		textDecoration: "none",
		fontSize: font.sm,
		isolation: "isolate",
	},
	link: {
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: `calc(-1 * ${stroke.focusGap})`,
		transitionProperty: "background-color",
		transitionDuration: motion.fast,
	},
	coarse: { minBlockSize: { default: `calc(${density.row} - 4px)`, "@media (pointer: coarse)": density.control } },
	bar: {
		position: "absolute",
		insetBlock: 2,
		insetInlineStart: 0,
		inlineSize: "100%",
		zIndex: -1,
		borderRadius: corner.tag,
		backgroundColor: tint.accentSoft,
		transformOrigin: { default: "left", ":dir(rtl)": "right" },
		transitionProperty: "transform",
		transitionDuration: { default: motion.slow, "@media (prefers-reduced-motion: reduce)": "0s" },
		transitionTimingFunction: motion.easeOut,
	},
	label: { flexGrow: 1, minInlineSize: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	// a minus sign stays before its number in a right-to-left page
	value: { flexShrink: 0, fontVariantNumeric: "tabular-nums", fontWeight: weight.medium, unicodeBidi: "plaintext" },
	share: { flexShrink: 0, unicodeBidi: "plaintext", inlineSize: "3.2em", textAlign: "end", fontVariantNumeric: "tabular-nums", color: color.muted },
	head: { display: "flex", justifyContent: "space-between", gap: space.md, paddingInline: space.sm, paddingBlockEnd: space.xs, fontSize: font.xs, fontWeight: weight.medium, color: color.muted },
	headLabel: { flexGrow: 1 },
	// value and extra columns line up row to row once there's more than one number
	column: { flexShrink: 0, inlineSize: "4.25rem", textAlign: "end", fontVariantNumeric: "tabular-nums", unicodeBidi: "plaintext" },
	// too narrow for every number: the extra columns give way and the value stays
	extra: { display: { default: null, "@container (max-width: 26rem)": "none" } },
	frame: { containerType: "inline-size", inlineSize: "100%", minInlineSize: 0 },
	button: {
		inlineSize: "100%",
		borderWidth: 0,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		fontFamily: "inherit",
		textAlign: "start",
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: `calc(-1 * ${stroke.focusGap})`,
		transitionProperty: "background-color",
		transitionDuration: motion.fast,
	},
	icon: { display: "inline-flex", flexShrink: 0 },
})

export interface BarListItem<M> {
	readonly id: string
	readonly label: string
	readonly value: number
	/** A favicon, a flag, a ColorDot before the label. */
	readonly icon?: View.Content<M> | undefined
	/** Makes the row a link to its own report. */
	readonly href?: string | undefined
	/** More numbers after the value, in the order of `headings` past the first two: views, bounce. */
	readonly columns?: ReadonlyArray<string | View.Content<M>> | undefined
}

export interface BarListOptions<M> {
	/** What's ranked: "Top pages". */
	readonly label: string
	/** The rows, in any order: the largest goes first. */
	readonly items: ReadonlyArray<BarListItem<M>>
	/** Writes a value, such as "$1.2K" or "38%". Plain numbers in the reader's format otherwise. */
	readonly format?: ((value: number) => string) | undefined
	/** Shows each row's share of the total after its value. */
	readonly share?: boolean | undefined
	/** Column headings over the rows: ["Page", "Views"], then one per extra column. */
	readonly headings?: ReadonlyArray<string> | undefined
	/** Makes each row a button that asks for this: filter the page by it. */
	readonly onSelect?: ((id: string) => M) | undefined
	/** Keeps the given order instead of putting the largest first. */
	readonly sorted?: boolean | undefined
	/** Draws only this many rows. */
	readonly limit?: number | undefined
	readonly locale?: string | undefined
	readonly style?: Style | undefined
}


export { barShares }

/** Ranked rows with a bar behind each, as long as its share of the largest. */
export const BarList = <M>(h: Html.H<M>, options: BarListOptions<M>): View.Content<M> => {
	const ordered = options.sorted === false ? options.items : [...options.items].sort((a, b) => b.value - a.value)
	const rows = options.limit === undefined ? ordered : ordered.slice(0, options.limit)
	const shares = barShares(rows.map((r) => r.value))
	const total = options.items.reduce((sum, r) => sum + Math.max(0, r.value), 0)
	const format = options.format ?? ((n: number) => formatNumber(n, localeOf(h, options.locale)))
	const wide = options.items.some((r) => (r.columns?.length ?? 0) > 0)
	const headings = options.headings ?? []
	return h.div.attrs(sx(wide && styles.frame, options.style)).children(
		headings.length === 0
			? null
			: h.div.attrs({ "aria-hidden": "true", ...sx(styles.head) }).children(
				h.span.attrs(sx(styles.headLabel)).children(headings[0]),
				headings.slice(1).map((text, i) => h.span.key(String(i)).attrs(sx(wide && styles.column, i > 0 && styles.extra)).children(text)),
			),
		h.ul.attrs({ "aria-label": options.label, ...sx(styles.list) }).children(
			rows.map((row, i) => {
				const inner = [
					h.span.attrs({ "aria-hidden": "true", ...sx(styles.bar, share.of(shares[i]!.toFixed(4))) }),
					row.icon === undefined ? null : h.span.attrs({ "aria-hidden": "true", ...sx(styles.icon) }).children(row.icon),
					h.span.attrs({ dir: "auto", title: row.label, ...sx(styles.label) }).children(row.label),
					h.span.attrs(sx(styles.value, wide && styles.column)).children(format(row.value)),
					options.share === true ? h.span.attrs(sx(styles.share)).children(sharePercent(total === 0 ? 0 : Math.max(0, row.value) / total, localeOf(h, options.locale))) : null,
					(row.columns ?? []).map((cell, k) => h.span.key(`c${k}`).attrs(sx(styles.column, styles.extra)).children(cell)),
				]
				return h.li.key(row.id).children(
					row.href !== undefined
						? h.a.attrs({ href: row.href, ...sx(styles.row, styles.link, styles.coarse) }).children(...inner)
						: options.onSelect !== undefined
							? h.button.attrs({ type: "button", ...sx(styles.row, styles.button, styles.coarse) }).on("click", options.onSelect(row.id)).children(...inner)
							: h.div.attrs(sx(styles.row)).children(...inner),
				)
			}),
		),
	)
}
