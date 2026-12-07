import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { type Style, sx } from "./Sx.ts"
import { color, corner, font, space, stroke, weight } from "./tokens.stylex.ts"
import { countLabel, currencyOf, labels, localeOf } from "./Locale.ts"
import { orderSummaryLabels } from "./locale/en/orderSummary.ts"

const { t } = labels(orderSummaryLabels)

// OrderSummary: what an order or a cart comes to: its lines, then subtotal, discount, shipping, tax
// and the total. Amounts are whole minor units (cents), so the sums never pick up a stray fraction of a
// cent, and they're written in the order's currency for the reader's locale. `orderTotals` does the
// sums for a checkout that needs them; the view only writes them down. Tax is rounded once, on the
// taxed amount, not line by line.
//
//   OrderSummary(h, { currency: "USD", lines: cart.lines, discount: { label: "WELCOME10", amount: 1200 }, shipping: 0, taxRate: 0.0825 })

const styles = stylex.create({
	root: { display: "grid", gap: space.md, minInlineSize: 0, fontSize: font.sm },
	card: { padding: space.lg, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card, backgroundColor: color.panel },
	title: { margin: 0, fontSize: font.base, fontWeight: weight.semibold },
	lines: { display: "grid", gap: space.md, margin: 0, padding: 0, listStyle: "none" },
	line: { display: "grid", gridTemplateColumns: "auto minmax(0, 1fr) auto", alignItems: "center", columnGap: space.md },
	noThumb: { gridTemplateColumns: "minmax(0, 1fr) auto" },
	thumb: { position: "relative", inlineSize: 48, blockSize: 48, borderRadius: corner.control, backgroundColor: color.app, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, overflow: "hidden" },
	thumbImage: { inlineSize: "100%", blockSize: "100%", objectFit: "cover", display: "block" },
	qty: {
		position: "absolute",
		insetBlockStart: -1,
		insetInlineEnd: -1,
		minInlineSize: 18,
		blockSize: 18,
		paddingInline: 4,
		display: "grid",
		placeItems: "center",
		borderRadius: corner.pill,
		backgroundColor: color.muted,
		color: color.panel,
		fontSize: 11,
		fontWeight: weight.semibold,
		fontVariantNumeric: "tabular-nums",
	},
	what: { display: "grid", gap: 2, minInlineSize: 0 },
	sr: { position: "absolute", inlineSize: 1, blockSize: 1, overflow: "hidden", clipPath: "inset(50%)", whiteSpace: "nowrap" },
	name: { fontWeight: weight.medium, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	detail: { fontSize: font.xs, color: color.muted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	// an amount reads left to right on any page, so a minus sign and a currency code stay put
	amount: { direction: "ltr", unicodeBidi: "isolate", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap", textAlign: "end" },
	was: { display: "block", fontSize: font.xs, color: color.muted, textDecoration: "line-through" },
	sums: { display: "grid", gap: space.xs, margin: 0, paddingBlockStart: space.md, borderBlockStartWidth: stroke.hairline, borderBlockStartStyle: "solid", borderBlockStartColor: color.line },
	row: { display: "flex", justifyContent: "space-between", gap: space.md },
	key: { margin: 0, color: color.muted },
	value: { margin: 0, direction: "ltr", unicodeBidi: "isolate", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" },
	saving: { color: color.success },
	code: { marginInlineStart: space.xs, paddingInline: 4, borderRadius: corner.tag, backgroundColor: color.app, fontSize: font.xs, color: color.fg, fontVariantNumeric: "tabular-nums" },
	total: { paddingBlockStart: space.sm, marginBlockStart: space.xs, borderBlockStartWidth: stroke.hairline, borderBlockStartStyle: "solid", borderBlockStartColor: color.line, fontSize: font.base, fontWeight: weight.semibold },
	totalKey: { color: color.fg },
	currency: { marginInlineEnd: space.xs, fontSize: font.xs, fontWeight: weight.regular, color: color.muted },
})

export interface OrderLine {
	readonly id: string
	readonly name: string
	/** Size, color, plan: "Oat · Large". */
	readonly detail?: string
	readonly quantity: number
	/** One unit's price, in minor units (cents). */
	readonly unitPrice: number
	/** The price before a sale, per unit, struck through beside the line. */
	readonly compareAt?: number
	readonly image?: string
}

export interface OrderSummaryOptions {
	/** What was ordered, in the order shown. */
	readonly lines: ReadonlyArray<OrderLine>
	/** ISO 4217: "USD", "EUR", "JPY". */
	readonly currency: string
	/** Off the subtotal, in minor units, with the code or reason: { label: "WELCOME10", amount: 1200 }. */
	readonly discount?: { readonly label: string; readonly amount: number }
	/** In minor units; 0 reads "Free". Leave out while it isn't known yet. */
	readonly shipping?: number
	/** A rate such as 0.0825, applied to the subtotal after the discount. */
	readonly taxRate?: number
	/** Tax already in the prices, as in much of Europe: shown as "Including VAT", not added. */
	readonly taxIncluded?: boolean
	/** The tax line's name; "Tax" by default, "VAT" or "GST" elsewhere. */
	readonly taxLabel?: string
	/** A heading over it: "Order summary". */
	readonly title?: string
	/** Draws it on a bordered card. */
	readonly card?: boolean
	readonly locale?: string
	readonly style?: Style
}

export interface OrderTotals {
	readonly items: number
	readonly subtotal: number
	readonly discount: number
	readonly shipping: number | null
	readonly tax: number
	readonly total: number
}

/** The order's sums, in minor units: items, subtotal, discount, shipping, tax and total. */
export const orderTotals = (options: Pick<OrderSummaryOptions, "lines" | "discount" | "shipping" | "taxRate" | "taxIncluded">): OrderTotals => {
	const items = options.lines.reduce((n, l) => n + l.quantity, 0)
	const subtotal = options.lines.reduce((sum, l) => sum + Math.round(l.unitPrice) * l.quantity, 0)
	const discount = Math.min(subtotal, Math.max(0, Math.round(options.discount?.amount ?? 0)))
	const taxed = subtotal - discount
	const rate = options.taxRate ?? 0
	// included tax is the part of the price that was tax: price − price / (1 + rate)
	const tax = options.taxIncluded === true ? Math.round(taxed - taxed / (1 + rate)) : Math.round(taxed * rate)
	const shipping = options.shipping === undefined ? null : Math.max(0, Math.round(options.shipping))
	return { items, subtotal, discount, shipping, tax, total: taxed + (shipping ?? 0) + (options.taxIncluded === true ? 0 : tax) }
}

const money = (currency: string, locale?: string) => {
	const format = new Intl.NumberFormat(locale, { style: "currency", currency })
	const digits = format.resolvedOptions().maximumFractionDigits ?? 2
	return (minor: number) => format.format(minor / 10 ** digits)
}

/** An order's lines, then subtotal, discount, shipping, tax and total, in its currency. */
export const OrderSummary = <M>(h: Html.H<M>, options: OrderSummaryOptions): View.Content<M> => {
	const write = money(currencyOf(h, options.currency), localeOf(h, options.locale))
	const totals = orderTotals(options)
	const thumbs = options.lines.some((l) => l.image !== undefined)
	const taxLabel = options.taxLabel ?? "Tax"
	const row = (key: string, label: View.Content<M> | string, value: string, valueStyle?: Style) =>
		h.div.key(key).attrs(sx(styles.row)).children(h.dt.attrs(sx(styles.key)).children(label), h.dd.attrs(sx(styles.value, valueStyle)).children(value))
	return h.section.attrs(sx(styles.root, options.card && styles.card, options.style)).children(
		options.title === undefined ? null : h.h3.attrs(sx(styles.title)).children(options.title),
		h.ul.attrs({ "aria-label": countLabel(h, totals.items, "item", localeOf(h, options.locale)), ...sx(styles.lines) }).children(
			options.lines.map((l) =>
				h.li.key(l.id).attrs(sx(styles.line, !thumbs && styles.noThumb)).children(
					thumbs
						? h.span.attrs(sx(styles.thumb)).children(
							l.image === undefined ? null : h.img.attrs({ src: l.image, alt: "", loading: "lazy", ...sx(styles.thumbImage) }),
							h.span.attrs({ "aria-hidden": "true", ...sx(styles.qty) }).children(String(l.quantity)),
						)
						: null,
					h.span.attrs(sx(styles.what)).children(
						h.span.attrs({ dir: "auto", ...sx(styles.name) }).children(l.name),
						h.span.attrs({ dir: "auto", ...sx(styles.detail) }).children(
							[l.detail, thumbs && l.quantity === 1 ? undefined : `${l.quantity} × ${write(l.unitPrice)}`].filter((x) => x !== undefined).join(" · ") || null,
						),
					),
					h.span.attrs(sx(styles.amount)).children(
						l.compareAt === undefined || l.compareAt <= l.unitPrice ? null : h.del.attrs(sx(styles.was)).children(h.span.attrs(sx(styles.sr)).children(t(h, "orderSummary.was")), write(l.compareAt * l.quantity)),
						write(l.unitPrice * l.quantity),
					),
				)),
		),
		h.dl.attrs(sx(styles.sums)).children(
			row("subtotal", "Subtotal", write(totals.subtotal)),
			options.discount === undefined || totals.discount === 0
				? null
				: row("discount", h.span.children(t(h, "orderSummary.discount"), h.span.attrs(sx(styles.code)).children(options.discount.label)), `−${write(totals.discount)}`, styles.saving),
			row("shipping", "Shipping", totals.shipping === null ? "Calculated at next step" : totals.shipping === 0 ? "Free" : write(totals.shipping)),
			options.taxRate === undefined ? null : row("tax", options.taxIncluded === true ? `Including ${taxLabel}` : taxLabel, write(totals.tax)),
			h.div.key("total").attrs(sx(styles.row, styles.total)).children(
				h.dt.attrs(sx(styles.key, styles.totalKey)).children(t(h, "orderSummary.total")),
				h.dd.attrs(sx(styles.value)).children(h.span.attrs(sx(styles.currency)).children(currencyOf(h, options.currency)), write(totals.total)),
			),
		),
	)
}
