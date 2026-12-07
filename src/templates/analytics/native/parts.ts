import { Pressable } from "@effect/ui-native/kit/Pressable"
import type * as Native from "@effect/ui-native/Native"
import type { View } from "effect/ui"
import type { ChartFormat } from "../../../charts/Data.ts"
import { formatShort } from "../../../charts/Format.ts"
import { Sparkline } from "../../../native/Sparkline.ts"
import { type Theme, themed, themeOf } from "../../../native/Theme.ts"
import { signedPercent } from "../components/format.ts"

// What the analytics screens share on a phone: cards, a number with its change and trend, and a
// pressable row.

export const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	scroll: { flex: 1 },
	content: { padding: t.space.lg, gap: t.space.lg, paddingBottom: t.space.xxl },
	card: { gap: t.space.md, padding: t.space.lg, borderRadius: t.corner.card, borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel },
	cardHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: t.space.md },
	title: { ...t.type.control, fontSize: t.font.base, fontWeight: t.weight.semibold, color: t.color.fg },
	hint: { ...t.type.body, fontSize: t.font.sm, color: t.color.muted },
	stats: { flexDirection: "row", flexWrap: "wrap", gap: t.space.md },
	stat: { flexGrow: 1, flexBasis: "40%", gap: t.space.xs, padding: t.space.lg, borderRadius: t.corner.card, borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel },
	statLabel: { ...t.type.body, fontSize: t.font.sm, color: t.color.muted },
	statValue: { ...t.type.pageTitle, fontSize: t.font.xl, color: t.color.fg, fontVariant: ["tabular-nums"] },
	statFoot: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: t.space.sm },
	change: { ...t.type.meta, fontVariant: ["tabular-nums"] },
	row: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.control, paddingVertical: t.space.sm },
	rowLine: { borderTopWidth: t.stroke.hairline, borderColor: t.color.line },
	rowPressed: { opacity: 0.6 },
	rowText: { flex: 1, minWidth: 0, gap: 2 },
	rowTitle: { ...t.type.body, color: t.color.fg },
	rowMeta: { ...t.type.meta, color: t.color.muted, fontVariant: ["tabular-nums"] },
	rowValue: { ...t.type.body, color: t.color.fg, fontVariant: ["tabular-nums"] },
	loading: { padding: t.space.lg, gap: t.space.lg },
} as const))

/** Green when the change is good, red when it isn't: down is good for some numbers. */
export const changeColor = (theme: Theme, change: number, good: "up" | "down" = "up") =>
	change === 0 ? theme.color.muted : (change > 0) === (good === "up") ? theme.color.success : theme.color.danger

export interface StatTileOptions {
	readonly label: string
	readonly value: number
	readonly format?: ChartFormat
	/** the change against the period before, as a fraction; none without a comparison */
	readonly change?: number | undefined
	readonly good?: "up" | "down"
	readonly trend: ReadonlyArray<number | null>
	readonly locale: string
}

/** One number that matters: its value, how it changed and its trend. */
export const StatTile = <M>(h: Native.H<M>, o: StatTileOptions) => {
	const theme = themeOf(h)
	const s = styles(theme)
	const value = formatShort(o.value, o.format, o.locale)
	const change = o.change === undefined ? undefined : signedPercent(o.change, o.locale)
	return h.view.key(o.label).style(s.stat).prop("accessible", true).prop("accessibilityLabel", `${o.label}, ${value}${change === undefined ? "" : `, ${change} vs the period before`}`).children(
		h.text.style(s.statLabel).prop("numberOfLines", 1).children(o.label),
		h.text.style(s.statValue).prop("numberOfLines", 1).prop("adjustsFontSizeToFit", true).children(value),
		h.view.style(s.statFoot).children(
			change === undefined ? h.view : h.text.style({ ...s.change, color: changeColor(theme, o.change ?? 0, o.good) }).children(change),
			Sparkline(h, { label: o.label, values: o.trend, width: 56, height: 20 }),
		),
	)
}

export interface RowOptions<M> {
	readonly key: string
	readonly title: string
	readonly meta?: string
	readonly value?: string
	/** what's at its start: an avatar, a sparkline */
	readonly lead?: Native.NoTextInput<M>
	/** what's at its end, after the value */
	readonly trail?: Native.NoTextInput<M>
	readonly onPress?: M
	/** read out in place of the row's words */
	readonly label?: string
	readonly first?: boolean
	readonly testID?: string
}

/** A row in a card: a title over a meta line, and a value; a button with `onPress`. */
export const Row = <M>(h: Native.H<M>, o: RowOptions<M>) => {
	const s = styles(themeOf(h))
	const style = o.first === true ? s.row : { ...s.row, ...s.rowLine }
	const children = [
		o.lead ?? null,
		h.view.style(s.rowText).children(
			h.text.style(s.rowTitle).prop("numberOfLines", 1).children(o.title),
			o.meta === undefined ? null : h.text.style(s.rowMeta).prop("numberOfLines", 1).children(o.meta),
		),
		o.value === undefined ? null : h.text.style(s.rowValue).children(o.value),
		o.trail ?? null,
	]
	const label = o.label ?? [o.title, o.meta, o.value].filter((x) => x !== undefined).join(", ")
	if (o.onPress === undefined) return h.view.key(o.key).style(style).prop("accessible", true).prop("accessibilityLabel", label).prop("testID", o.testID).children(...children)
	return Pressable(h, { onPress: o.onPress, props: { pressedStyle: s.rowPressed } })
		.key(o.key)
		.style(style)
		.prop("role", "button")
		.prop("accessibilityLabel", label)
		.prop("testID", o.testID)
		.children(...children)
}

/** A card with a heading. */
export const Card = <M>(h: Native.H<M>, title: string | null, children: ReadonlyArray<View.Input<M, unknown>>, key?: string) => {
	const s = styles(themeOf(h))
	const card = h.view.style(s.card).children(
		title === null ? null : h.text.style(s.title).prop("role", "heading").children(title),
		...children,
	)
	return key === undefined ? card : card.key(key)
}

/** The width a chart gets inside a card on a screen `width` wide. */
export const chartWidth = (theme: Theme, width: number) => width - theme.space.lg * 4 - 2
