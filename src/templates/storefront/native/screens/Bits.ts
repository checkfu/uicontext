import type * as Native from "@effect/ui-native/Native"
import { type Theme, themed } from "../../../../native/Theme.ts"
import { Drawing, Shape } from "../../../../native/Icon.ts"
import { type ArtView, artScene } from "../../components/ProductArt.core.ts"
import { money } from "../../domain/Shop.ts"
import type { Cents, Fulfillment, Kind } from "../../domain/Store.ts"
import type { Tone } from "../../../../variants.ts"

// Small pieces the phone's screens share: a product's picture, a price with its sale, and where an
// order stands in the shopper's words.

const styles = themed((t) => ({
	tile: { borderRadius: t.corner.card, borderWidth: t.stroke.hairline, borderColor: t.color.line, overflow: "hidden" },
	price: { flexDirection: "row", alignItems: "baseline", gap: t.space.sm },
	now: { ...t.type.body, color: t.color.fg, fontWeight: t.weight.semibold, fontVariant: ["tabular-nums"] },
	sale: { color: t.color.danger },
	was: { ...t.type.meta, color: t.color.muted, textDecorationLine: "line-through", fontVariant: ["tabular-nums"] },
} as const))

/**
 * A product's picture, as the browser draws it (../../components/ProductArt.core.ts): `size` points
 * square, cropped from the 4:5 picture, or "fill" for the width it's given at 4:5.
 */
export const Tile = <M>(h: Native.H<M>, theme: Theme, product: { readonly kind: Kind; readonly color: string | null }, size: number | "fill", view?: ArtView) =>
	h.view.style({ ...styles(theme).tile, ...(size === "fill" ? { width: "100%" } : { width: size, height: size }) }).children(
		Drawing(h, { width: size, height: size === "fill" ? 500 : size, grid: { width: 400, height: 500 }, cover: true }, artScene(product.kind, product.color, view).map((shape, i) =>
			Shape(h, {
				key: String(i),
				d: shape.d,
				...(shape.fill === undefined ? {} : { fill: shape.fill }),
				...(shape.stroke === undefined ? {} : { stroke: shape.stroke, strokeWidth: shape.width ?? 1 }),
				...(shape.opacity === undefined ? {} : shape.stroke === undefined ? { fillOpacity: shape.opacity } : { strokeOpacity: shape.opacity }),
			}))),
	)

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
