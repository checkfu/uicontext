import type * as Native from "@effect/ui-native/Native"
import type { ChartFormat } from "../charts/Data.ts"
import { formatDelta, formatShort } from "../charts/Format.ts"
import { Sparkline } from "./Sparkline.ts"
import { type Theme, themed, themeOf } from "./Theme.ts"

// One number that matters on a phone: its value, how it changed against the period before, and its
// trend. Tiles go in a TileRow, which sizes them.
//
//   TileRow(h, { label: "Key numbers", width, tiles: [StatTile(h, { label: "Visitors", value, change, trend, locale })] })

const styles = themed((t) => ({
	tile: { gap: t.space.xs, padding: t.space.lg, borderRadius: t.corner.card, borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel },
	label: { ...t.type.body, fontSize: t.font.sm, color: t.color.muted },
	value: { ...t.type.pageTitle, fontSize: t.font.xl, color: t.color.fg, fontVariant: ["tabular-nums"] },
	foot: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: t.space.sm, minHeight: 20 },
	change: { ...t.type.meta, fontVariant: ["tabular-nums"] },
} as const))

/** Green when the change is good, red when it isn't: down is good for some numbers, and neither for others. */
export const changeColor = (theme: Theme, change: number, good: "up" | "down" | "neither" = "up") =>
	change === 0 || good === "neither" ? theme.color.muted : (change > 0) === (good === "up") ? theme.color.success : theme.color.danger

export interface StatTileOptions {
	readonly label: string
	/** null shows a dash: nothing to count yet */
	readonly value: number | null
	readonly format?: ChartFormat
	/** the change against the period before; none without a comparison */
	readonly change?: number | undefined
	/** how the change reads: a percent by default; a percent-of-a-percent reads better in points */
	readonly changeFormat?: ChartFormat
	readonly good?: "up" | "down" | "neither"
	readonly trend: ReadonlyArray<number | null>
	readonly locale: string
}

export const StatTile = <M>(h: Native.H<M>, o: StatTileOptions) => {
	const theme = themeOf(h)
	const s = styles(theme)
	const value = o.value === null ? "–" : formatShort(o.value, o.format, o.locale)
	const change = o.change === undefined ? undefined : formatDelta(o.change, o.changeFormat ?? { style: "percent", digits: 1 }, o.locale)
	return h.view.key(o.label).style(s.tile).prop("accessible", true).prop("accessibilityLabel", `${o.label}, ${o.value === null ? "none yet" : value}${change === undefined ? "" : `, ${change} vs the period before`}`).children(
		h.text.style(s.label).prop("numberOfLines", 1).children(o.label),
		h.text.style(s.value).prop("numberOfLines", 1).prop("adjustsFontSizeToFit", true).children(value),
		h.view.style(s.foot).children(
			change === undefined ? h.view : h.text.style({ ...s.change, color: changeColor(theme, o.change ?? 0, o.good) }).children(change),
			Sparkline(h, { label: o.label, values: o.trend, width: 56, height: 20 }),
		),
	)
}
