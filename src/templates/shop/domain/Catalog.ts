import { Schema } from "effect"
import { Art, Category, categoryLabel, Color, leftOf, type Product } from "./Product.ts"

// The catalog, a page at a time. The URL holds the search, `CatalogSearch` is what it asks the
// service for, and the service filters, sorts and pages with these; the page only draws what comes back.

export const Sort = /* @__PURE__ */ Schema.Literals(["featured", "newest", "price-low", "price-high", "name"])
export type Sort = typeof Sort.Type

export const sortLabel: Readonly<Record<Sort, string>> = {
	featured: "Featured", newest: "Newest", "price-low": "Price, low to high", "price-high": "Price, high to low", name: "Name",
}

/** What the catalog is narrowed to; an empty query and a null category match everything. */
export const CatalogSearch = /* @__PURE__ */ Schema.Struct({ query: Schema.String, category: Schema.NullOr(Category), sort: Sort })
export type CatalogSearch = typeof CatalogSearch.Type

/** The search as the URL's fields hold it: a key is left out where it asks for nothing. */
export interface CatalogFields {
	readonly q?: string | undefined
	readonly category?: Category | undefined
	readonly sort?: Sort | undefined
}

/** What a URL's fields ask the service for. */
export const searchOf = ({ q, category, sort }: CatalogFields): CatalogSearch => ({ query: (q ?? "").trim(), category: category ?? null, sort: sort ?? "featured" })

/** A product as a result shows it. */
export const ProductCard = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	name: Schema.String,
	category: Category,
	art: Art,
	blurb: Schema.String,
	price: Schema.Int,
	colors: Schema.Array(Color),
	left: Schema.Int,
})
export type ProductCard = typeof ProductCard.Type

export const CatalogPage = /* @__PURE__ */ Schema.Struct({
	products: Schema.Array(ProductCard),
	/** asks for the products after these; null at the end */
	next: Schema.NullOr(Schema.String),
	/** how many products match in all */
	total: Schema.Int,
	/** how many the words match in each category, whichever is chosen */
	counts: Schema.Array(Schema.Struct({ category: Category, count: Schema.Int })),
})
export type CatalogPage = typeof CatalogPage.Type

export const PRODUCTS_PER_PAGE = 12

const cardOf = (p: Product): ProductCard => ({ id: p.id, name: p.name, category: p.category, art: p.art, blurb: p.blurb, price: p.price, colors: p.colors, left: leftOf(p) })

const padded = (n: number) => String(n).padStart(12, "0")
const LAST = 999_999_999_999

/** Where a product stands in a sort, first to last as text; its id parts two in the same place. */
const placeOf = (sort: Sort) => (p: Product): string => {
	switch (sort) {
		case "featured": return `${padded(p.rank)} ${p.id}`
		case "newest": return `${padded(LAST - Math.floor(Date.parse(p.added) / 1000))} ${p.id}`
		case "price-low": return `${padded(p.price)} ${p.id}`
		case "price-high": return `${padded(LAST - p.price)} ${p.id}`
		case "name": return `${p.name.toLowerCase()} ${p.id}`
	}
}

const textOf = (p: Product) => [p.name, categoryLabel[p.category], p.blurb, ...p.colors.map((c) => c.name)].join(" ").toLowerCase()

/**
 * The page after the cursor `after`, or the first. Every word of the query has to match. The cursor is
 * the last product's place rather than a count, so one added or withdrawn since then doesn't shift the pages.
 */
export const catalogPage = (products: ReadonlyArray<Product>, search: CatalogSearch, after?: string): CatalogPage => {
	const words = search.query.toLowerCase().split(/\s+/u).filter((word) => word !== "")
	const found = products.filter((p) => {
		const text = textOf(p)
		return words.every((word) => text.includes(word))
	})
	const place = placeOf(search.sort)
	const matching = found
		.filter((p) => search.category === null || p.category === search.category)
		.map((product) => ({ product, at: place(product) }))
		.sort((a, b) => (a.at < b.at ? -1 : 1))
	const rest = after === undefined ? matching : matching.filter(({ at }) => at > after)
	const shown = rest.slice(0, PRODUCTS_PER_PAGE)
	const last = shown.at(-1)
	return {
		products: shown.map(({ product }) => cardOf(product)),
		next: last === undefined || rest.length === shown.length ? null : last.at,
		total: matching.length,
		counts: Category.literals.map((category) => ({ category, count: found.filter((p) => p.category === category).length })),
	}
}
