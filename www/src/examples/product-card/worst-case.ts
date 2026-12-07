import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { ProductCard } from "../../../../src/ProductCard.ts"
import { sx } from "../../../../src/Sx.ts"
import { space } from "../../../../src/tokens.stylex.ts"
import { germanLabel, longTitle } from "../_shared/worst-data.ts"
import { Art } from "./art.ts"

const styles = stylex.create({
	grid: { display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 10rem), 1fr))", gap: space.xl, inlineSize: "min(100%, 48rem)" },
})

// a title that runs past two lines, a German compound with nowhere to break, a price in yen with
// seven digits and a sale, twelve colors, the last one left, an add under way, no rating, a narrow
// column, and an Arabic card right to left
const twelve = ["#111", "#444", "#777", "#aaa", "#ddd", "#b4532a", "#5f7a4a", "#26324d", "#d8c9a8", "#8a3b6e", "#3b8a85", "#e2b13c"].map((value, i) => ({ name: `Color ${i + 1}`, value }))

const Message = UiSchema.TaggedEnum({ ClickedAdd: {} })

export const ProductCardWorstCase = Html.component({
	name: "ProductCardWorstCase",
	model: Schema.Struct({}),
	message: Message,
}).make({
	init: () => ({}),
	update: { ClickedAdd: ($) => $.model },
	view: (h) =>
		h.div.attrs(sx(styles.grid)).children(
			h.div.key("long").children(ProductCard(h, { title: longTitle, href: "#long", image: Art(h, "jacket", "#26324d"), price: 1_234_567, compareAt: 1_500_000, from: true, currency: "JPY", locale: "ja-JP", rating: { value: 3.25, count: 1_284_000 }, colors: twelve, stock: 1, onAdd: Message.ClickedAdd(), onQuickView: Message.ClickedAdd() })),
			h.div.key("de").children(ProductCard(h, { title: germanLabel, href: "#de", image: Art(h, "lamp", "#e2b13c"), square: true, price: 0.99, currency: "EUR", locale: "de-DE", adding: true, onAdd: Message.ClickedAdd() })),
			h.div.key("x").children(ProductCard(h, { title: "x", href: "#x", image: Art(h, "bag", "#777"), price: 0, soldOut: true, onAdd: Message.ClickedAdd() })),
			h.div.key("ar").attrs({ dir: "rtl", lang: "ar" }).children(ProductCard(h, { title: "سترة واقية من المطر بقبعة قابلة للطي", href: "#ar", image: Art(h, "jacket", "#5f7a4a"), price: 1450, compareAt: 1800, currency: "EGP", locale: "ar-EG", rating: { value: 4.5, count: 87 }, colors: twelve.slice(0, 3), stock: 3, onAdd: Message.ClickedAdd() })),
		),
})

export const example = { title: "Worst case" }
