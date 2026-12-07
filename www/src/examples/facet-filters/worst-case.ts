import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { type Facet, FacetFilters, FacetValue } from "../../../../src/FacetFilters.ts"
import { sx } from "../../../../src/Sx.ts"
import { space } from "../../../../src/tokens.stylex.ts"
import { germanLabel, longTitle } from "../_shared/worst-data.ts"

const styles = stylex.create({ wrap: { display: "grid", gap: space.lg, inlineSize: "min(100%, 16rem)" } })

// forty brands to search, a label longer than the column, a word with nowhere to break, counts of
// 0, 1 and 1,284, Arabic, a facet with one option, German number formats and a weight in kilograms
const brands = Array.from({ length: 40 }, (_, i) => ({ value: `b${i}`, label: `Brand ${String.fromCharCode(65 + (i % 26))}${i >= 26 ? "2" : ""}`, count: (i * 37) % 90 }))

const facets: ReadonlyArray<Facet> = [
	{
		kind: "options",
		id: "fit",
		label: longTitle,
		options: [
			{ value: "long", label: longTitle, count: 1284 },
			{ value: "word", label: germanLabel, count: 1 },
			{ value: "ar", label: "مقاس واسع للغاية", count: 0 },
			{ value: "none", label: "Unlisted", count: 0 },
			{ value: "x", label: "X" },
		],
	},
	{ kind: "options", id: "brand", label: "Brand", options: brands },
	{ kind: "options", id: "one", label: "Gift wrap", options: [{ value: "yes", label: "Available", count: 1_284_093 }] },
	{ kind: "range", id: "weight", label: "Gewicht", min: 0, max: 2500, step: 50, unit: "kilogram" },
	{ kind: "range", id: "price", label: "Preis", min: 0, max: 1_000_000, step: 1000, currency: "EUR" },
]

const Message = UiSchema.TaggedEnum({ Changed: { value: FacetValue } })

export const FacetFiltersWorstCase = Html.component({
	name: "FacetFiltersWorstCase",
	model: Schema.Struct({ value: FacetValue }),
	message: Message,
}).make({
	init: () => ({ value: { fit: ["long", "word", "none"], brand: ["b39"], price: [125_000, 990_000] } }),
	update: { Changed: ($, { value }) => $.evolve({ value }) },
	view: (h, { value }) =>
		h.div.attrs(sx(styles.wrap)).children(
			FacetFilters(h, {
				key: "worst",
				props: { facets, value, locale: "de-DE", id: "worst-facets" },
				onEmit: { RequestedChange: ({ value: next }) => Message.Changed({ value: next }) },
			}),
		),
})

export const example = { title: "Worst case" }
