import { Pressable } from "@effect/ui-native/kit/Pressable"
import type * as Native from "@effect/ui-native/Native"
import { barShares, sharePercent } from "../charts/Data.ts"
import { formatNumber } from "../domain/Format.ts"
import { localeRead } from "../locale/labels.ts"
import { mix, themed, themeOf, pressFeedback } from "./Theme.ts"

// Ranked rows with a bar behind each, as long as its share of the largest: top pages, countries,
// plans. Each row reads as "label: value" to a screen reader; with `onSelect` a row is a button.
//
//   BarList(h, { label: "Revenue by plan", items, format: (n) => usd.format(n), share: true })

export interface BarListItem<M> {
	readonly id: string
	readonly label: string
	readonly value: number
	/** A flag or a ColorDot before the label. */
	readonly icon?: Native.NoTextInput<M> | undefined
	/** More numbers after the value, in the order of `headings` past the first two: views, bounce. */
	readonly columns?: ReadonlyArray<string> | undefined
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
	/** Makes each row a button that asks for this: filter the screen by it. */
	readonly onSelect?: ((id: string) => M) | undefined
	/** Keeps the given order instead of putting the largest first. */
	readonly sorted?: boolean | undefined
	/** Draws only this many rows. */
	readonly limit?: number | undefined
	readonly locale?: string | undefined
}

const styles = themed((t) => ({
	list: { gap: t.space.xxs },
	head: { flexDirection: "row", gap: t.space.md, paddingHorizontal: t.space.sm, paddingBottom: t.space.xs },
	headText: { ...t.type.meta, color: t.color.muted, fontWeight: t.weight.medium },
	row: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.row, paddingHorizontal: t.space.sm, borderRadius: t.corner.tag, overflow: "hidden" },
	pressed: { backgroundColor: t.color.hover },
	// above the bar, which is drawn first
	content: { flex: 1, flexDirection: "row", alignItems: "center", gap: t.space.md, zIndex: 1 },
	bar: { position: "absolute", top: 0, bottom: 0, start: 0, borderRadius: t.corner.tag, backgroundColor: mix(t.color.accent, t.color.panel, 0.14) },
	label: { ...t.type.body, color: t.color.fg, flex: 1, minWidth: 0 },
	value: { ...t.type.body, color: t.color.fg, fontWeight: t.weight.medium, fontVariant: ["tabular-nums"] },
	column: { ...t.type.body, color: t.color.muted, minWidth: 48, textAlign: "right", fontVariant: ["tabular-nums"] },
	share: { ...t.type.meta, color: t.color.muted, minWidth: 40, textAlign: "right", fontVariant: ["tabular-nums"] },
} as const))

/** Ranked rows with a bar behind each, as long as its share of the largest. */
export const BarList = <M>(h: Native.H<M>, options: BarListOptions<M>) => {
	const s = styles(themeOf(h))
	const locale = options.locale ?? localeRead(h)?.locale
	const ordered = options.sorted === false ? options.items : [...options.items].sort((a, b) => b.value - a.value)
	const rows = options.limit === undefined ? ordered : ordered.slice(0, options.limit)
	const shares = barShares(rows.map((r) => r.value))
	const total = options.items.reduce((sum, r) => sum + Math.max(0, r.value), 0)
	const format = options.format ?? ((n: number) => formatNumber(n, locale))
	const headings = options.headings ?? []
	return h.view.children(
		headings.length > 0 &&
			h.view.style(s.head).prop("importantForAccessibility", "no-hide-descendants").prop("accessibilityElementsHidden", true).children(
				h.text.style({ ...s.headText, flex: 1 }).children(headings[0]!),
				...headings.slice(1).map((text, i) => h.text.key(String(i)).style({ ...s.headText, minWidth: 48, textAlign: "right" }).children(text)),
			),
		h.view.style(s.list).prop("role", "list").prop("accessibilityLabel", options.label).children(
			...rows.map((row, i) => {
				const shown = format(row.value)
				const part = options.share === true ? sharePercent(total === 0 ? 0 : Math.max(0, row.value) / total, locale) : null
				const said = [`${row.label}: ${shown}`, part, ...(row.columns ?? []).map((c, k) => (headings[k + 2] === undefined ? c : `${headings[k + 2]} ${c}`))].filter((x) => x !== null).join(", ")
				return Pressable(h, options.onSelect === undefined ? {} : { onPress: options.onSelect(row.id), props: { ...pressFeedback(s.pressed) } })
					.key(row.id)
					.style(s.row)
					.prop("role", options.onSelect === undefined ? undefined : "button")
					.prop("accessible", true)
					.prop("accessibilityLabel", said)
					.children(
						h.view.style({ ...s.bar, width: `${(shares[i]! * 100).toFixed(2)}%` as `${number}%` }),
						h.view.style(s.content).children(
							row.icon,
							h.text.style(s.label).prop("numberOfLines", 1).children(row.label),
							h.text.style(s.value).children(shown),
							part !== null && h.text.style(s.share).children(part),
							...(row.columns ?? []).map((cell, k) => h.text.key(`c${k}`).style(s.column).children(cell)),
						),
					)
			}),
		),
	)
}
