import { Pressable } from "@effect/ui-native/kit/Pressable"
import type * as Native from "@effect/ui-native/Native"
import { RowSeparator } from "../../../native/Separator.ts"
import { type Theme, themed, themeOf, pressFeedback } from "../../../native/Theme.ts"

// What the analytics screens share on a phone: cards and a pressable row.

export const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	scroll: { flex: 1 },
	content: { padding: t.space.lg, gap: t.space.lg, paddingBottom: t.space.xxl },
	card: { gap: t.space.md, padding: t.space.lg, borderRadius: t.corner.card, borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel },
	cardHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: t.space.md },
	title: { ...t.type.control, fontSize: t.font.base, fontWeight: t.weight.semibold, color: t.color.fg },
	hint: { ...t.type.body, fontSize: t.font.sm, color: t.color.muted },
	statValue: { ...t.type.pageTitle, fontSize: t.font.xl, color: t.color.fg, fontVariant: ["tabular-nums"] },
	change: { ...t.type.meta, fontVariant: ["tabular-nums"] },
	row: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.control, paddingVertical: t.space.sm },
	rowPressed: { opacity: t.state.pressed },
	rowText: { flex: 1, minWidth: 0, gap: t.space.xxs },
	rowTitle: { ...t.type.body, color: t.color.fg },
	rowMeta: { ...t.type.meta, color: t.color.muted, fontVariant: ["tabular-nums"] },
	rowValue: { ...t.type.body, color: t.color.fg, fontVariant: ["tabular-nums"] },
	loading: { padding: t.space.lg, gap: t.space.lg },
} as const))

export { changeColor, StatTile } from "../../../native/StatTile.ts"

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
	/** the last in its card draws no hairline under it */
	readonly last?: boolean
	/** where its hairline starts: past the lead, under the title */
	readonly inset?: number
	readonly testID?: string
}

/** A row in a card: a title over a meta line, and a value; a button with `onPress`. */
export const Row = <M>(h: Native.H<M>, o: RowOptions<M>) => {
	const s = styles(themeOf(h))
	const style = s.row
	const children = [
		o.lead ?? null,
		h.view.style(s.rowText).children(
			h.text.style(s.rowTitle).prop("numberOfLines", 1).children(o.title),
			o.meta === undefined ? null : h.text.style(s.rowMeta).prop("numberOfLines", 1).children(o.meta),
		),
		o.value === undefined ? null : h.text.style(s.rowValue).children(o.value),
		o.trail ?? null,
		o.last === true ? null : RowSeparator(h, { inset: o.inset ?? 0 }),
	]
	const label = o.label ?? [o.title, o.meta, o.value].filter((x) => x !== undefined).join(", ")
	if (o.onPress === undefined) return h.view.key(o.key).style(style).prop("accessible", true).prop("accessibilityLabel", label).prop("testID", o.testID).children(...children)
	return Pressable(h, { onPress: o.onPress, props: { ...pressFeedback(s.rowPressed) } })
		.key(o.key)
		.style(style)
		.prop("role", "button")
		.prop("accessibilityLabel", label)
		.prop("testID", o.testID)
		.children(...children)
}

/** A card with a heading. */
export const Card = <M>(h: Native.H<M>, title: string | null, children: ReadonlyArray<Native.NoTextInput<M, unknown>>, key?: string) => {
	const s = styles(themeOf(h))
	const card = h.view.style(s.card).children(
		title === null ? null : h.text.style(s.title).prop("role", "heading").children(title),
		...children,
	)
	return key === undefined ? card : card.key(key)
}

/** The width a chart gets inside a card on a screen `width` wide. */
export const chartWidth = (theme: Theme, width: number) => width - theme.space.lg * 4 - 2
