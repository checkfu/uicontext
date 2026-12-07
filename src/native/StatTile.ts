import type * as Native from "@effect/ui-native/Native"
import type { ChartFormat, StatChange } from "../charts/Data.ts"
import { formatDelta, formatShort } from "../charts/Format.ts"
import { localeRead } from "../locale/labels.ts"
import { Skeleton } from "./Skeleton.ts"
import { Sparkline } from "./Sparkline.ts"
import { type Theme, themed, themeOf } from "./Theme.ts"
import { a11yState } from "./AccessibilityState.ts"

// One number that matters on a phone: its value, how it changed against the period before, and its
// trend. It takes the browser's Stat options. Tiles go in a TileRow, which sizes them.
//
//   TileRow(h, { label: "Key numbers", width, tiles: [StatTile(h, { label: "Visitors", value, change: { value: 0.08, period: "vs October" }, trend })] })

const styles = themed((t) => ({
	tile: { gap: t.space.xs, padding: t.space.lg, borderRadius: t.corner.card, borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel },
	label: { ...t.type.body, fontSize: t.font.sm, color: t.color.muted },
	value: { ...t.type.pageTitle, fontSize: t.font.xl, color: t.color.fg, fontVariant: ["tabular-nums"] },
	foot: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: t.space.sm, minHeight: 20 },
	changes: { flexShrink: 1, minWidth: 0 },
	change: { ...t.type.meta, fontVariant: ["tabular-nums"] },
	period: { ...t.type.meta, color: t.color.muted },
} as const))

/** Green when the change is good, red when it isn't: down is good for some numbers, and neither for others. */
export const changeColor = (theme: Theme, change: number, good: "up" | "down" | "neither" = "up") =>
	change === 0 || good === "neither" ? theme.color.muted : (change > 0) === (good === "up") ? theme.color.success : theme.color.danger

export interface StatTileOptions {
	readonly label: string
	/** null shows a dash: nothing to count yet */
	readonly value: number | null
	readonly format?: ChartFormat | undefined
	/** the change against a period: a fraction for a percent, or an amount (`as: "absolute"`); a bare number is a change against the period before */
	readonly change?: StatChange | number | undefined
	/** how a bare-number change reads: a percent by default; a percent-of-a-percent reads better in points */
	readonly changeFormat?: ChartFormat | undefined
	/** which way is good: up (revenue, the default), down (latency, churn) or neither */
	readonly good?: "up" | "down" | "neither" | undefined
	/** recent values, oldest first, drawn as a sparkline */
	readonly trend?: ReadonlyArray<number | null> | undefined
	/** shows a placeholder in the value's place */
	readonly loading?: boolean | undefined
	/** the app's locale by default */
	readonly locale?: string | undefined
}

export const StatTile = <M>(h: Native.H<M>, o: StatTileOptions) => {
	const theme = themeOf(h)
	const s = styles(theme)
	const locale = o.locale ?? localeRead(h)?.locale
	const change = o.change === undefined ? undefined : typeof o.change === "number" ? { value: o.change, period: "" } : o.change
	const changeFormat: ChartFormat = typeof o.change === "number"
		? (o.changeFormat ?? { style: "percent", digits: 1 })
		: o.change?.as === "absolute" ? (o.format ?? { style: "number" }) : { style: "percent", digits: 1 }
	const value = o.value === null ? "–" : formatShort(o.value, o.format, locale)
	const delta = change === undefined ? undefined : formatDelta(change.value, changeFormat, locale)
	const period = change === undefined || change.period === "" ? "vs the period before" : change.period
	if (o.loading === true) {
		return h.view.key(o.label).style(s.tile).prop("accessible", true).prop("accessibilityLabel", `${o.label}, loading`).prop("accessibilityState", a11yState({ busy: true })).children(
			h.text.style(s.label).prop("numberOfLines", 1).children(o.label),
			Skeleton(h, { shape: "text", width: "60%", height: theme.font.xl }),
			h.view.style(s.foot),
		)
	}
	return h.view.key(o.label).style(s.tile).prop("accessible", true).prop("accessibilityLabel", `${o.label}, ${o.value === null ? "none yet" : value}${delta === undefined ? "" : `, ${delta} ${period}`}`).children(
		h.text.style(s.label).prop("numberOfLines", 1).children(o.label),
		h.text.style(s.value).prop("numberOfLines", 1).prop("adjustsFontSizeToFit", true).children(value),
		h.view.style(s.foot).children(
			delta === undefined
				? h.view
				: h.view.style(s.changes).children(
						h.text.style({ ...s.change, color: changeColor(theme, change?.value ?? 0, o.good) }).prop("numberOfLines", 1).children(delta),
						change?.period !== "" && h.text.style(s.period).prop("numberOfLines", 1).children(change?.period ?? ""),
					),
			o.trend !== undefined && Sparkline(h, { label: o.label, values: o.trend, width: 56, height: 20 }),
		),
	)
}

/** The browser's name for it. */
export const Stat = StatTile
export type StatOptions = StatTileOptions
