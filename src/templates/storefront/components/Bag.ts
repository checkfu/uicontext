import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Progress } from "../../../Progress.ts"
import { sx, liveRegion } from "../../../Sx.ts"
import { color, corner, density, font, motion, space, stroke, weight } from "../../../tokens.stylex.ts"
import { FREE_SHIPPING, money, moneyExact, type Totals, variantLabel } from "../domain/Shop.ts"
import type { CartLine } from "../domain/Store.ts"
import { productHref } from "../routes.ts"
import { Price, QuantityStepper, srOnly } from "./Bits.ts"
import { ProductArt } from "./ProductArt.ts"
import { formatCount } from "../../../domain/Format.ts"
import { localeOf } from "../../../Locale.ts"

// The bag's rows and its totals, shared by the slide-over, the bag page and checkout. A row edits
// its quantity in place and removes with one press (Undo comes from the toast); a row asking for
// more than is left says so and caps the stepper.

const styles = stylex.create({
	list: { listStyle: "none", margin: 0, padding: 0, display: "grid" },
	row: {
		display: "grid", gridTemplateColumns: "72px minmax(0, 1fr)", columnGap: space.lg, rowGap: space.sm, paddingBlock: space.lg,
		borderBlockEndWidth: stroke.hairline, borderBlockEndStyle: "solid", borderBlockEndColor: color.line,
	},
	rowCompact: { gridTemplateColumns: "56px minmax(0, 1fr) auto", alignItems: "center", paddingBlock: space.md },
	thumb: { display: "block", inlineSize: "100%", aspectRatio: "4 / 5", borderRadius: `calc(${corner.card} - 4px)`, overflow: "hidden", backgroundColor: color.raised, gridRow: "span 2" },
	thumbCompact: { position: "relative", display: "block" },
	qtyBadge: {
		position: "absolute", insetBlockStart: -6, insetInlineEnd: -6, minInlineSize: 20, blockSize: 20, paddingInline: 5, boxSizing: "border-box",
		display: "grid", placeItems: "center", borderRadius: corner.pill, backgroundColor: color.fg, color: color.panel, fontSize: font.xs, fontWeight: weight.semibold, fontVariantNumeric: "tabular-nums",
	},
	head: { display: "flex", justifyContent: "space-between", alignItems: "start", gap: space.md, minInlineSize: 0 },
	info: { display: "grid", gap: 2, minInlineSize: 0 },
	title: {
		color: color.fg, textDecoration: "none", fontWeight: weight.medium, fontSize: font.base, lineHeight: 1.35, overflowWrap: "anywhere",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, borderRadius: corner.tag,
	},
	variant: { color: color.muted, fontSize: font.sm },
	total: { fontVariantNumeric: "tabular-nums", fontWeight: weight.medium, whiteSpace: "nowrap" },
	// a sale line: the total, and what it was under it
	lineTotal: { flexDirection: "column", alignItems: "flex-end", rowGap: 2 },
	controls: { gridColumn: "2", display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.md, flexWrap: "wrap" },
	remove: {
		borderWidth: 0, backgroundColor: "transparent", padding: 0, minBlockSize: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": density.control }, paddingInline: space.xs,
		color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } }, fontFamily: "inherit", fontSize: font.sm, cursor: "pointer",
		textDecorationLine: "underline", textUnderlineOffset: 3, textDecorationColor: color.lineStrong,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, borderRadius: `calc(${corner.control} - 2px)`,
		transitionProperty: "color", transitionDuration: motion.fast,
	},
	warn: { gridColumn: "2", margin: 0, color: color.warning, fontSize: font.sm },
	summary: { display: "grid", gap: space.sm, margin: 0, fontSize: font.sm },
	sumRow: { display: "flex", justifyContent: "space-between", gap: space.md, color: color.muted },
	sumValue: { color: color.fg, fontVariantNumeric: "tabular-nums", margin: 0, textAlign: "end" },
	saving: { color: color.success },
	sumTotal: {
		display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: space.md, paddingBlockStart: space.md, marginBlockStart: space.xs,
		borderBlockStartWidth: stroke.hairline, borderBlockStartStyle: "solid", borderBlockStartColor: color.line, color: color.fg, fontSize: font.lg, fontWeight: weight.semibold,
	},
	totalValue: { margin: 0, fontVariantNumeric: "tabular-nums", display: "flex", alignItems: "baseline", gap: space.sm },
	currency: { color: color.faint, fontSize: font.xs, fontWeight: weight.medium },
	note: { color: color.faint, fontSize: font.xs, margin: 0 },
})

export interface LinesOptions<M> {
	readonly lines: ReadonlyArray<CartLine>
	/** small rows without controls, for checkout's summary */
	readonly readOnly?: boolean
	readonly onQuantity?: (line: CartLine, quantity: number) => M
	readonly onRemove?: (line: CartLine, index: number) => M
}

export const BagLines = <M>(h: Html.H<M>, options: LinesOptions<M>) =>
	h.ul.attrs({ "aria-label": "Items in your bag", ...sx(styles.list) }).children(options.lines.map((line, index) => {
		const label = variantLabel(line)
		const over = line.quantity > line.stock
		const link = productHref(line.handle, line.variant)
		if (options.readOnly === true) {
			return h.li.key(line.variant).attrs(sx(styles.row, styles.rowCompact)).children(
				h.span.attrs(sx(styles.thumbCompact)).children(h.span.attrs(sx(styles.thumb)).children(
					ProductArt(h, { kind: line.kind, color: line.color })),
					h.span.attrs({ "aria-hidden": "true", ...sx(styles.qtyBadge) }).children(String(line.quantity)),
				),
				h.span.attrs(sx(styles.info)).children(
					h.span.attrs(sx(styles.title)).children(line.title),
					h.span.attrs(sx(styles.variant)).children([label, `Qty ${line.quantity}`].filter(Boolean).join(" · ")),
				),
				h.span.attrs(sx(styles.total)).children(money(line.price * line.quantity, localeOf(h, undefined) ?? "en-US")),
			)
		}
		return h.li.key(line.variant).attrs({ "data-line": line.variant, ...sx(styles.row) }).children(
			h.a.attrs({ href: link, tabindex: "-1", "aria-hidden": "true", ...sx(styles.thumb) }).children(ProductArt(h, { kind: line.kind, color: line.color })),
			h.div.attrs(sx(styles.head)).children(
				h.div.attrs(sx(styles.info)).children(
					h.a.attrs({ href: link, ...sx(styles.title) }).children(line.title),
					label !== "" && h.span.attrs(sx(styles.variant)).children(label),
					// one price per line: the unit price only once there's more than one
					line.quantity > 1 && h.span.attrs(sx(styles.variant)).children(`${money(line.price, localeOf(h, undefined) ?? "en-US")} each`),
				),
				h.span.attrs(sx(styles.total)).children(
					h.span.attrs(sx(srOnly)).children("Line total "),
					Price(h, { price: line.price * line.quantity, compareAt: line.compareAt == null ? null : line.compareAt * line.quantity, style: styles.lineTotal }),
				),
			),
			h.div.attrs(sx(styles.controls)).children(
				options.onQuantity !== undefined && QuantityStepper(h, {
					label: `Quantity of ${line.title}${label === "" ? "" : `, ${label}`}`, value: line.quantity, max: Math.max(line.stock, line.quantity, 1), small: true,
					onChange: (quantity) => options.onQuantity!(line, quantity),
				}),
				options.onRemove !== undefined && h.button.attrs({ type: "button", "aria-label": `Remove ${line.title}${label === "" ? "" : `, ${label}`}`, ...sx(styles.remove) })
					.on("click", options.onRemove(line, index)).children("Remove"),
			),
			h.p.attrs({ role: "status", ...sx(liveRegion.quiet, styles.warn) }).children(over ? line.stock === 0 ? "Sold out. Remove it to check out." : `Only ${line.stock} left. Lower the quantity to check out.` : null),
		)
	}))

/** How far the bag is from free shipping, as a bar; full once it's free. */
export const FreeShipping = <M>(h: Html.H<M>, subtotal: number) => {
	const left = FREE_SHIPPING - subtotal
	return Progress(h, {
		key: "free-shipping",
		label: left <= 0 ? "Your order ships free" : `Add ${money(left, localeOf(h, undefined) ?? "en-US")} for free shipping`,
		value: Math.min(subtotal, FREE_SHIPPING), max: FREE_SHIPPING, showValue: false, size: "sm", tone: left <= 0 ? "success" : "accent",
	})
}

export interface SummaryOptions {
	readonly totals: Totals
	readonly code?: string | null
	/** what the shipping line says before there's a country: "Calculated at checkout" */
	readonly shippingPending?: string
	readonly taxPending?: string
	readonly itemCount?: number
}

export const Summary = <M>(h: Html.H<M>, options: SummaryOptions) => {
	const { totals } = options
	const row = (label: string, value: string, saving = false) =>
		h.div.key(label).attrs(sx(styles.sumRow)).children(h.dt.children(label), h.dd.attrs(sx(styles.sumValue, saving && styles.saving)).children(value))
	return h.dl.attrs(sx(styles.summary)).children(
		row(options.itemCount === undefined ? "Subtotal" : `Subtotal (${formatCount(options.itemCount, "item", "items", localeOf(h, undefined) ?? "en-US")})`, moneyExact(totals.subtotal, localeOf(h, undefined) ?? "en-US")),
		totals.discount > 0 && row(`Discount${options.code == null ? "" : ` (${options.code})`}`, `−${moneyExact(totals.discount, localeOf(h, undefined) ?? "en-US")}`, true),
		row("Shipping", totals.shipping === null ? (options.shippingPending ?? "Calculated at checkout") : totals.shipping === 0 ? "Free" : moneyExact(totals.shipping, localeOf(h, undefined) ?? "en-US")),
		totals.taxIncluded
			? null
			: row("Estimated tax", totals.tax === null ? (options.taxPending ?? "Calculated at checkout") : moneyExact(totals.tax, localeOf(h, undefined) ?? "en-US")),
		h.div.attrs(sx(styles.sumTotal)).children(
			h.dt.children("Total"),
			h.dd.attrs(sx(styles.totalValue)).children(h.span.attrs(sx(styles.currency)).children("USD"), moneyExact(totals.total, localeOf(h, undefined) ?? "en-US")),
		),
		totals.taxIncluded && totals.tax !== null && h.p.attrs(sx(styles.note)).children(`Includes ${moneyExact(totals.tax, localeOf(h, undefined) ?? "en-US")} in taxes`),
	)
}
