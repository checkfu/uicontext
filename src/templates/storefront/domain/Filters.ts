import type { CollectionRoute, Sort } from "../routes.ts"
import { inStock, offered, priceRange } from "./Shop.ts"
import type { Product } from "./Store.ts"

// What narrows and orders a collection, for both hosts: the sizes, colors, price, stock and words
// a product must match, and the orders it can be sorted in.

export const sorts: ReadonlyArray<{ readonly value: Sort; readonly label: string }> = [
	{ value: "featured", label: "Featured" },
	{ value: "newest", label: "Newest" },
	{ value: "price-asc", label: "Price, low to high" },
	{ value: "price-desc", label: "Price, high to low" },
	{ value: "rating", label: "Top rated" },
]

export interface Filters {
	readonly sizes: ReadonlyArray<string>
	readonly colors: ReadonlyArray<string>
	readonly min: number | null
	readonly max: number | null
	readonly stock: boolean
	readonly q: string
}

export const noFilters: Filters = { sizes: [], colors: [], min: null, max: null, stock: false, q: "" }

const split = (value: string | undefined) => (value === undefined || value === "" ? [] : value.split(","))

export const filtersOf = (search: CollectionRoute["search"]): Filters => ({
	sizes: split(search.size), colors: split(search.color), min: search.min ?? null, max: search.max ?? null, stock: search.stock === "1", q: search.q?.trim() ?? "",
})

/** How many filters are on, not counting the words. */
export const filterCount = (f: Filters) => f.sizes.length + f.colors.length + (f.min !== null || f.max !== null ? 1 : 0) + (f.stock ? 1 : 0)

/** The products that pass every filter, in the chosen order. */
export const applyFilters = (products: ReadonlyArray<Product>, f: Filters, sort: Sort) => {
	const words = f.q.toLowerCase().split(/\s+/u).filter(Boolean)
	const passed = products.filter((p) => {
		const variants = offered(p).filter((v) =>
			(f.sizes.length === 0 || (v.size !== null && f.sizes.includes(v.size))) &&
			(f.colors.length === 0 || (v.color !== null && f.colors.includes(v.color))) &&
			(f.min === null || v.price >= f.min * 100) && (f.max === null || v.price <= f.max * 100) &&
			(!f.stock || v.stock > 0))
		if (variants.length === 0) return false
		const text = `${p.title} ${p.kind} ${p.colors.join(" ")} ${p.tags.join(" ")}`.toLowerCase()
		return words.every((w) => text.includes(w))
	})
	const price = (p: Product) => priceRange(p).min
	const sorted = [...passed]
	switch (sort) {
		case "newest": sorted.sort((a, b) => b.createdAt.localeCompare(a.createdAt)); break
		case "price-asc": sorted.sort((a, b) => price(a) - price(b)); break
		case "price-desc": sorted.sort((a, b) => price(b) - price(a)); break
		case "rating": sorted.sort((a, b) => b.rating - a.rating || b.reviews - a.reviews); break
		// featured: what's in stock first, then the most reviewed
		case "featured": sorted.sort((a, b) => Number(inStock(b)) - Number(inStock(a)) || b.reviews - a.reviews)
	}
	return sorted
}

/** Whole-dollar bounds for a price filter. */
export const boundsOf = (products: ReadonlyArray<Product>): readonly [number, number] => {
	const prices = products.flatMap((p) => offered(p).map((v) => v.price))
	if (prices.length === 0) return [0, 100]
	return [Math.floor(Math.min(...prices) / 100), Math.ceil(Math.max(...prices) / 100)]
}
