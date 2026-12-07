import { describe, expect, it } from "vitest"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { ProductCard } from "../src/ProductCard.ts"
import { ssr, textOf } from "./kit-harness.ts"

const page = (view: (h: Html.H<never>) => unknown) =>
	Html.component({ name: "Page", model: Schema.Struct({}), message: Schema.Never }).make({ init: () => ({}), update: ($) => $.model, view: (h) => view(h as never) as never })

const base = { title: "Storm Shell Jacket", href: "/products/storm", price: 148, locale: "en-US", currency: "USD" }

describe("product card", () => {
	it("reads a sale, its rating, its colors and the last few", async () => {
		const html = await ssr(page((h) => ProductCard(h, {
			...base,
			image: h.img.attrs({ src: "/a.jpg", alt: "" }),
			compareAt: 198,
			rating: { value: 4.6, count: 1284 },
			colors: [{ name: "Moss", value: "#5f7a4a" }, { name: "Navy", value: "#26324d" }],
			stock: 2,
			onAdd: "add" as never,
			onQuickView: "peek" as never,
		})), {})
		const text = textOf(html)
		expect(html).toContain('aria-label="Storm Shell Jacket"')
		expect(text).toContain("Sale price $148")
		expect(text).toContain("Was $198")
		expect(text).toContain("Rated 4.6 out of 5, from 1,284 ratings")
		expect(html).toContain('aria-label="2 colors: Moss, Navy"')
		expect(text).toContain("Only 2 left")
		expect(html).toContain('aria-label="Add Storm Shell Jacket to cart"')
		expect(html).toContain('aria-label="Quick view: Storm Shell Jacket"')
		expect((html.match(/href="\/products\/storm"/gu) ?? []).length).toBe(2)
	})

	it("marks sold out without Add, and a range with From", async () => {
		const html = await ssr(page((h) => ProductCard(h, { ...base, image: h.span, price: 24.5, from: true, soldOut: true, stock: 1, onAdd: "add" as never })), {})
		expect(textOf(html)).toContain("Sold out")
		expect(textOf(html)).toContain("From $24.50")
		expect(textOf(html)).not.toContain("Only 1 left")
		expect(html).not.toContain("to cart")
	})
})
