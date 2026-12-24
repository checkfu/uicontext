import { Route } from "effect/ui"
import { Schema } from "effect"
import { type CatalogFields, Sort } from "./domain/Catalog.ts"
import { Category } from "./domain/Product.ts"

// Every screen has a URL, and the choices that change what a screen shows are typed search params:
// the catalog's words, category and sort, and a product's color and size. So Back, a reload and a
// link sent to a friend all come back to the same thing. A value the Schema doesn't know, such as
// `?sort=cheapest`, is dropped and the rest of the URL still works. Build links with
// `ShopRoute.print`, never by hand.
export const ShopRoute = Route.union({
	Catalog: Route.make("/", { search: { q: Schema.optional(Schema.String), category: Schema.optional(Category), sort: Schema.optional(Sort) } }),
	Product: Route.make("/products/:id", { params: { id: Schema.String }, search: { color: Schema.optional(Schema.String), size: Schema.optional(Schema.String) } }),
	Basket: Route.make("/basket"),
	Checkout: Route.make("/checkout"),
	Order: Route.make("/orders/:id", { params: { id: Schema.String } }),
	NotFound: Route.make("/*"),
})
export type ShopRoute = typeof ShopRoute.Type

/** The catalog narrowed to `fields`; an empty query and the usual sort stay out of the URL. */
export const catalogRoute = ({ q, category, sort }: CatalogFields = {}): ShopRoute => ShopRoute.Catalog({
	search: {
		...(q === undefined || q.trim() === "" ? {} : { q }),
		...(category === undefined ? {} : { category }),
		...(sort === undefined || sort === "featured" ? {} : { sort }),
	},
})
export const catalogHref = (fields: CatalogFields = {}) => ShopRoute.print(catalogRoute(fields))

export const productHref = (id: string, options: { readonly color?: string; readonly size?: string } = {}) => ShopRoute.print(ShopRoute.Product({ params: { id }, search: options }))
export const basketHref = () => ShopRoute.print(ShopRoute.Basket())
export const checkoutHref = () => ShopRoute.print(ShopRoute.Checkout())
