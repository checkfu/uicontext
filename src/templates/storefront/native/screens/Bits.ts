import type * as Native from "@effect/ui-native/Native"
import { type Theme, themed } from "../../../../native/Theme.ts"
import { money, swatch } from "../../domain/Shop.ts"
import type { Cents, Fulfillment, Kind } from "../../domain/Store.ts"
import type { Tone } from "../../../../variants.ts"

// Small pieces the phone's screens share: a product's tile, a price with its sale, and where an
// order stands in the shopper's words.

const styles = themed((t) => ({
	tile: { alignItems: "center", justifyContent: "center", borderRadius: t.corner.card, borderWidth: t.stroke.hairline, borderColor: t.color.line },
	letter: { fontWeight: t.weight.semibold, opacity: 0.7 },
	price: { flexDirection: "row", alignItems: "baseline", gap: t.space.sm },
	now: { ...t.type.body, color: t.color.fg, fontWeight: t.weight.semibold, fontVariant: ["tabular-nums"] },
	sale: { color: t.color.danger },
	was: { ...t.type.meta, color: t.color.muted, textDecorationLine: "line-through", fontVariant: ["tabular-nums"] },
} as const))

/** Dark ink on a light swatch, light on a dark one. */
const inkOn = (hex: string) => {
	const n = Number.parseInt(hex.slice(1), 16)
	const lum = (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255
	return lum > 0.6 ? "#1c1917" : "#ffffff"
}

/** The product's color as a square, with the first letter of its kind: the sample ships no photos. */
/** A product's square: `size` points wide, or "fill" for the width it's given. */
export const Tile = <M>(h: Native.H<M>, theme: Theme, product: { readonly kind: Kind; readonly color: string | null }, size: number | "fill") => {
	const fill = swatch(product.color)
	const box = size === "fill" ? { width: "100%", aspectRatio: 1 } as const : { width: size, height: size }
	return h.view
		.style({ ...styles(theme).tile, ...box, backgroundColor: fill })
		.prop("importantForAccessibility", "no-hide-descendants")
		.prop("accessibilityElementsHidden", true)
		.children(h.text.style({ ...styles(theme).letter, fontSize: size === "fill" ? 120 : Math.round(size * 0.4), color: inkOn(fill) }).children(product.kind.slice(0, 1).toUpperCase()))
}

/** "$48", or "$38 $48" with the old price struck through on sale; "From" when the variants differ. */
export const Price = <M>(h: Native.H<M>, theme: Theme, price: { readonly min: Cents; readonly max?: Cents; readonly compareAt: Cents | null }) => {
	const s = styles(theme)
	const from = price.max !== undefined && price.max > price.min ? "From " : ""
	const sale = price.compareAt !== null && price.compareAt > price.min
	return h.view.style(s.price).children(
		h.text.style({ ...s.now, ...(sale ? s.sale : {}) }).children(`${from}${money(price.min)}`),
		sale && h.text.style(s.was).prop("accessibilityLabel", `was ${money(price.compareAt!)}`).children(money(price.compareAt!)),
	)
}

/** Where an order stands, for the shopper. */
export const orderStatus = (f: Fulfillment): { readonly label: string; readonly tone: Tone } =>
	f === "unfulfilled" ? { label: "Processing", tone: "warning" }
	: f === "fulfilled" ? { label: "Packed", tone: "info" }
	: f === "in_transit" ? { label: "On its way", tone: "info" }
	: f === "delivered" ? { label: "Delivered", tone: "success" }
	: { label: "Canceled", tone: "neutral" }
