import type { Html } from "effect/ui/html"
import { ProductCard as Card } from "../../../ProductCard.ts"
import { inStock, priceRange, stockOf, swatch } from "../domain/Shop.ts"
import type { Product } from "../domain/Store.ts"
import { productHref } from "../routes.ts"
import { ProductImage } from "./ProductArt.ts"

// The shop's product in the kit's Product Card: its picture (a second angle on hover when it has no
// photos), its price in cents as dollars, its colors from the shop's palette, and Quick view.

export interface CardOptions<M> {
	readonly product: Product
	/** opens quick view; the button hides without it */
	readonly onQuickView?: M
	/** loads its picture early: the first row of a grid */
	readonly eager?: boolean
}

export const ProductCard = <M>(h: Html.H<M>, options: CardOptions<M>) => {
	const { product } = options
	const range = priceRange(product)
	const first = product.colors[0] ?? null
	const second = product.colors.length > 1 ? product.colors[1]! : first
	return Card(h, {
		title: product.title,
		href: productHref(product.handle),
		image: ProductImage(h, { kind: product.kind, color: first, media: product.media }),
		...(product.media.length === 0 ? { hoverImage: ProductImage(h, { kind: product.kind, color: second, view: "angle" }) } : {}),
		price: range.min / 100,
		compareAt: range.compareAt === null ? null : range.compareAt / 100,
		from: range.min !== range.max,
		currency: "USD",
		...(product.reviews > 0 ? { rating: { value: product.rating, count: product.reviews } } : {}),
		colors: product.colors.map((name) => ({ name, value: swatch(name) })),
		stock: stockOf(product),
		soldOut: !inStock(product),
		...(options.onQuickView === undefined ? {} : { onQuickView: options.onQuickView }),
	}).attrs({ "data-card": "" })
}
