import * as stylex from "@stylexjs/stylex"
import type { Html } from "effect/ui/html"
import { sx } from "../../../Sx.ts"
import { color, corner, font, leading, space, stroke, typography, weight } from "../../../tokens.stylex.ts"
import { deliveryLabel, FREE_FROM, type Delivery, type Totals } from "../domain/Basket.ts"
import { priceText } from "../domain/Money.ts"

const phone = "@container (max-width: 639px)"

/** What the shop's pages share: a scrolling page, its column, and a main part beside a summary. */
export const page = stylex.create({
	body: { display: "grid", alignContent: "start", gap: space.xl, inlineSize: "100%", maxInlineSize: 1120, marginInline: "auto", boxSizing: "border-box", paddingBlock: { default: space.xxl, [phone]: space.xl }, paddingInline: { default: space.xxl, [phone]: space.xl } },
	title: { margin: 0, fontFamily: typography.pageTitleFamily, fontSize: font.xxl, fontWeight: typography.pageTitleWeight, letterSpacing: typography.pageTitleTracking, lineHeight: leading.title, color: color.fg, overflowWrap: "anywhere" },
	split: { display: "grid", alignItems: "start", gap: space.xxl, gridTemplateColumns: { default: "minmax(0, 1fr) 320px", "@container (max-width: 859px)": "minmax(0, 1fr)" } },
	summary: { display: "grid", gap: space.lg, padding: space.xl, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card, backgroundColor: color.panel, minInlineSize: 0 },
	summaryTitle: { margin: 0, fontSize: font.lg, fontWeight: weight.semibold, lineHeight: leading.title },
	note: { margin: 0, fontSize: font.sm, lineHeight: leading.body, color: color.muted },
	wide: { inlineSize: "100%", boxSizing: "border-box" },
})

const styles = stylex.create({
	list: { display: "grid", gap: space.md, margin: 0, fontSize: font.base },
	row: { display: "flex", justifyContent: "space-between", gap: space.lg },
	term: { color: color.muted },
	value: { margin: 0, fontVariantNumeric: "tabular-nums", textAlign: "end", overflowWrap: "anywhere" },
	total: { paddingBlockStart: space.lg, borderBlockStartWidth: stroke.hairline, borderBlockStartStyle: "solid", borderBlockStartColor: color.line, fontWeight: weight.semibold },
	strong: { color: color.fg },
})

/** Subtotal, delivery and total, as the basket, checkout and an order all show them. */
export const TotalsList = <M>(h: Html.H<M>, totals: Totals, delivery: Delivery, locale: string) => {
	const row = (term: string, value: string, last = false) => h.div.key(term).attrs(sx(styles.row, last && styles.total)).children(
		h.dt.attrs(sx(last ? styles.strong : styles.term)).children(term),
		h.dd.attrs(sx(styles.value)).children(value),
	)
	return h.dl.attrs(sx(styles.list)).children(
		row("Subtotal", priceText(totals.subtotal, locale)),
		row(delivery === "express" ? "Express delivery" : "Standard delivery", totals.delivery === 0 ? "Free" : priceText(totals.delivery, locale)),
		row("Total", priceText(totals.total, locale), true),
	)
}

/** What a delivery option costs, beside its name: "$5.00, or free from $75.00". */
export const deliveryHint = (delivery: Delivery, cost: number, locale: string): string =>
	cost === 0 ? "Free" : delivery === "standard" ? `${priceText(cost, locale)}, or free from ${priceText(FREE_FROM, locale)}` : priceText(cost, locale)

export { deliveryLabel }
