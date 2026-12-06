import type { Html } from "effect/ui/html"
import type { VariantSet } from "../../../VariantEditor.ts"
import { VariantPicker } from "../../../VariantPicker.ts"
import { swatch } from "../domain/Shop.ts"
import type { Product } from "../domain/Store.ts"

// A product's color and size, as the kit's VariantPicker: color swatches, then sizes. A size that's
// sold out in the chosen color stays pickable, struck through; one that isn't made in it isn't
// offered. A product in "One size" has no size to pick. The page shows the price and stock itself.

/** The product's options and variants as the kit keeps them: color first, then size, each only when there's a choice. */
export const variantSetOf = (product: Product): VariantSet => {
	const hasColor = product.colors.length > 0
	const hasSize = product.sizes.length > 0 && !(product.sizes.length === 1 && product.sizes[0] === "One size")
	return {
		options: [...(hasColor ? [{ name: "Color", values: product.colors }] : []), ...(hasSize ? [{ name: "Size", values: product.sizes }] : [])],
		variants: product.variants.map((v) => ({
			values: [...(hasColor ? [v.color ?? ""] : []), ...(hasSize ? [v.size ?? ""] : [])],
			price: v.price / 100,
			sku: v.sku,
			stock: v.stock,
			offered: v.offered,
		})),
	}
}

export interface ProductOptionsOptions<M> {
	/** names the radio groups; unique on the page */
	readonly id: string
	readonly product: Product
	readonly size: string | null
	readonly color: string | null
	readonly onSize: (size: string) => M
	readonly onColor: (color: string) => M
	/** the shopper pressed Add without a size */
	readonly missingSize?: boolean
}

export const ProductOptions = <M>(h: Html.H<M>, options: ProductOptionsOptions<M>) => {
	const { product } = options
	const set = variantSetOf(product)
	const colorAt = set.options.findIndex((o) => o.name === "Color")
	const sizeAt = set.options.findIndex((o) => o.name === "Size")
	const picked = set.options.map((_, i) => (i === colorAt ? options.color : options.size))
	return VariantPicker(h, {
		id: options.id,
		value: set,
		picked,
		swatches: Object.fromEntries(product.colors.map((c) => [c, swatch(c)])),
		missing: options.missingSize === true,
		hideUnmade: true,
		hideSummary: true,
		// the page keeps color and size apart: a new color is that, else the size that changed
		onPick: (next) => {
			const c = colorAt === -1 ? null : next[colorAt] ?? null
			return c !== null && c !== options.color ? options.onColor(c) : options.onSize(next[sizeAt] ?? options.size ?? "")
		},
	})
}
