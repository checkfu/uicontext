import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { type Facet, FacetFilters, FacetValue, ticked } from "../../../../src/FacetFilters.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, font, space } from "../../../../src/tokens.stylex.ts"
import { type Product, products } from "./products.ts"

const wide = "@container (min-width: 40rem)"

const styles = stylex.create({
	frame: { containerType: "inline-size", inlineSize: "min(100%, 48rem)" },
	layout: { display: "grid", gridTemplateColumns: { default: "1fr", [wide]: "14rem minmax(0, 1fr)" }, gap: space.xl, alignItems: "start" },
	results: { display: "grid", gap: space.sm, fontSize: font.sm, color: color.fg },
	count: { margin: 0, color: color.muted },
	list: { display: "grid", gap: space.xs, margin: 0, padding: 0, listStyle: "none" },
	item: { display: "flex", justifyContent: "space-between", gap: space.md },
	price: { color: color.muted, fontVariantNumeric: "tabular-nums" },
})

const fields = ["category", "color", "material"] as const

// an item passes every facet but `skip`, so each facet counts what ticking one more of it would add
const passes = (p: Product, value: FacetValue, skip?: string) => {
	const price = value["price"] as readonly [number, number] | undefined
	return fields.every((f) => f === skip || ticked(value, f).length === 0 || ticked(value, f).includes(p[f]))
		&& (skip === "price" || price === undefined || (p.price >= price[0] && p.price <= price[1]))
}

const options = (field: (typeof fields)[number], value: FacetValue) =>
	[...new Set(products.map((p) => p[field]))].sort().map((v) => ({ value: v, label: v, count: products.filter((p) => p[field] === v && passes(p, value, field)).length }))

const facetsFor = (value: FacetValue): ReadonlyArray<Facet> => [
	{ kind: "options", id: "category", label: "Category", options: options("category", value) },
	{ kind: "range", id: "price", label: "Price", min: 0, max: 150, step: 5, currency: "USD" },
	{ kind: "options", id: "color", label: "Color", options: options("color", value), limit: 5 },
	{ kind: "options", id: "material", label: "Material", options: options("material", value) },
]

const Message = UiSchema.TaggedEnum({ Changed: { value: FacetValue } })

export const ShopShelf = Html.component({
	name: "ShopShelf",
	model: Schema.Struct({ value: FacetValue }),
	message: Message,
}).make({
	init: () => ({ value: { category: ["Kitchen"] } }),
	update: { Changed: ($, { value }) => $.evolve({ value }) },
	view: (h, { value }) => {
		const shown = products.filter((p) => passes(p, value))
		return h.div.attrs(sx(styles.frame)).children(
			h.div.attrs(sx(styles.layout)).children(
				FacetFilters(h, {
					key: "facets",
					props: { facets: facetsFor(value), value, folded: ["material"], searchFrom: 8, locale: "en-US" },
					onEmit: { RequestedChange: ({ value: next }) => Message.Changed({ value: next }) },
				}),
				h.div.attrs(sx(styles.results)).children(
					h.p.attrs({ role: "status", ...sx(styles.count) }).children(`Showing ${shown.length} of ${products.length}`),
					h.ul.attrs(sx(styles.list)).children(
						shown.map((p) => h.li.key(p.id).attrs(sx(styles.item)).children(h.span.children(p.name), h.span.attrs(sx(styles.price)).children(`$${p.price}`))),
					),
				),
			),
		)
	},
})

export const example = { title: "A shop's shelf", description: "Each count says what ticking it would show. Color shows five, then Show more; a ticked option or a price range becomes a chip to remove." }
