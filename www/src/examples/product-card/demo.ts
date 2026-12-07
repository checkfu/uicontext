import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { ProductCard } from "../../../../src/ProductCard.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, font, space } from "../../../../src/tokens.stylex.ts"
import { Art } from "./art.ts"

const styles = stylex.create({
	wrap: { display: "grid", gap: space.lg, inlineSize: "min(100%, 56rem)" },
	grid: { display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 12rem), 1fr))", gap: space.xl },
	note: { margin: 0, fontSize: font.sm, color: color.muted },
})

const products = [
	{ id: "shell", title: "Storm Shell Jacket", kind: "jacket", price: 148, compareAt: 198, rating: { value: 4.6, count: 1284 }, colors: [{ name: "Moss", value: "#5f7a4a" }, { name: "Navy", value: "#26324d" }, { name: "Rust", value: "#b4532a" }], stock: 12 },
	{ id: "mug", title: "Stoneware Mug", kind: "mug", price: 24, from: true, rating: { value: 4.9, count: 312 }, colors: [{ name: "Oat", value: "#d8c9a8" }, { name: "Slate", value: "#5b6470" }], stock: 2 },
	{ id: "lamp", title: "Pleated Table Lamp", kind: "lamp", price: 89.5, rating: { value: 4.2, count: 48 }, colors: [{ name: "Linen", value: "#e6dcc8" }], stock: 30 },
	{ id: "tote", title: "Waxed Canvas Tote", kind: "bag", price: 64, colors: [{ name: "Tan", value: "#b08a5a" }], soldOut: true },
] as const

const Message = UiSchema.TaggedEnum({
	ClickedAdd: { id: Schema.String },
	CompletedAdd: { id: Schema.String },
	ClickedQuickView: { id: Schema.String },
})

export const ShopGrid = Html.component({
	name: "ShopGrid",
	model: Schema.Struct({ cart: Schema.Array(Schema.String), adding: Schema.NullOr(Schema.String), peek: Schema.NullOr(Schema.String) }),
	message: Message,
}).make({
	init: () => ({ cart: [], adding: null, peek: null }),
	update: {
		ClickedAdd: ($, { id }) => $.evolve({ cart: [...$.model.cart, id] }),
		CompletedAdd: ($) => $.evolve({ adding: null }),
		ClickedQuickView: ($, { id }) => $.evolve({ peek: id }),
	},
	view: (h, model) =>
		h.div.attrs(sx(styles.wrap)).children(
			h.div.attrs(sx(styles.grid)).children(
				products.map((p) =>
					h.div.key(p.id).children(
						ProductCard(h, {
							title: p.title,
							href: `#${p.id}`,
							image: Art(h, p.kind, p.colors[0].value),
							hoverImage: Art(h, p.kind, (p.colors[1] ?? p.colors[0]).value, true),
							price: p.price,
							compareAt: "compareAt" in p ? p.compareAt : null,
							from: "from" in p,
							...("rating" in p ? { rating: p.rating } : {}),
							colors: p.colors,
							...("stock" in p ? { stock: p.stock } : {}),
							soldOut: "soldOut" in p,
							currency: "USD",
							locale: "en-US",
							onQuickView: Message.ClickedQuickView({ id: p.id }),
							onAdd: Message.ClickedAdd({ id: p.id }),
						}),
					)),
			),
			h.p.attrs({ "aria-live": "polite", ...sx(styles.note) }).children(
				model.cart.length === 0 ? "Your cart is empty" : `In your cart: ${model.cart.length} ${model.cart.length === 1 ? "item" : "items"}`,
				model.peek === null ? "" : ` · Quick view: ${products.find((p) => p.id === model.peek)?.title ?? ""}`,
			),
		),
})

export const example = { title: "A grid of products", description: "Hover a card for its second picture, Quick view and Add; on a touch screen they always show." }
