import { Query } from "effect/ui"
import { Schema } from "effect"

// What the shop sells. A product has one price and comes in colors and sizes; a variant is one color
// in one size, and stock is counted by variant.

export const shop = { name: "Quillmoor", mark: "Q" } as const

export const Category = /* @__PURE__ */ Schema.Literals(["kitchen", "desk", "home", "bags"])
export type Category = typeof Category.Type

export const categoryLabel: Readonly<Record<Category, string>> = { kitchen: "Kitchen", desk: "Desk", home: "Home", bags: "Bags" }

/** The drawing that stands for a product: see components/ProductArt.ts. */
export const Art = /* @__PURE__ */ Schema.Literals(["mug", "bowl", "bottle", "notebook", "lamp", "clock", "vase", "blanket", "candle", "tote", "pouch", "backpack"])
export type Art = typeof Art.Type

export const Color = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	name: Schema.String,
	/** the finish itself, as a hex color: what the swatch and the drawing show */
	value: Schema.String,
})
export type Color = typeof Color.Type

export const Variant = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	/** a color's id */
	color: Schema.String,
	/** null for a product that comes in one size */
	size: Schema.NullOr(Schema.String),
	/** how many are left; 0 is sold out */
	left: Schema.Int,
})
export type Variant = typeof Variant.Type

export const Product = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	name: Schema.String,
	category: Category,
	art: Art,
	/** one line, for a search result */
	blurb: Schema.String,
	about: Schema.String,
	facts: Schema.Array(Schema.Struct({ term: Schema.String, value: Schema.String })),
	/** in the currency's smallest unit: see Money.ts */
	price: Schema.Int,
	/** the day it went on sale */
	added: Schema.String,
	/** where the shop's own order puts it, 0 first */
	rank: Schema.Int,
	colors: Schema.Array(Color),
	sizes: Schema.Array(Schema.String),
	variants: Schema.Array(Variant),
})
export type Product = typeof Product.Type

/** How many are left across every color and size. */
export const leftOf = (product: Pick<Product, "variants">): number => product.variants.reduce((sum, v) => sum + v.left, 0)

/**
 * The variant a page shows for the options in its URL. An option the product doesn't have is ignored,
 * and one that isn't chosen falls to a variant that's in stock.
 */
export const variantFor = (product: Product, chosen: { readonly color?: string | undefined; readonly size?: string | undefined }): Variant | undefined => {
	const colored = product.variants.filter((v) => v.color === chosen.color)
	const colorOk = colored.length === 0 ? product.variants : colored
	const sized = colorOk.filter((v) => v.size === chosen.size)
	const matching = sized.length === 0 ? colorOk : sized
	return matching.find((v) => v.left > 0) ?? matching[0]
}

/** At or below this many, a page says how many are left. */
export const FEW = 5

/** What's left of a variant, as a badge says it. */
export const stockOf = (left: number): { readonly text: string; readonly tone: "danger" | "warning" | "success" } =>
	left <= 0 ? { text: "Sold out", tone: "danger" } : left <= FEW ? { text: `Only ${left} left`, tone: "warning" } : { text: "In stock", tone: "success" }

/** Fetched again after an order takes stock. */
export const ProductsTag = Query.Tag("shop/Products")

export class ProductNotFound extends Schema.TaggedError<ProductNotFound>()("ProductNotFound", { id: Schema.String }) {}
