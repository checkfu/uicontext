import { layer } from "@effect/vitest"
import { Query, Router } from "effect/ui"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { Effect, Layer, Option } from "effect"
import { TestClock } from "effect/testing"
import { describe, expect, it } from "vitest"
import { SampleLatency, SampleOutage } from "../../src/templates/shared/sample.ts"
import { ShopApp } from "../../src/templates/shop/App.ts"
import { type BasketLine, FREE_FROM, totalsOf } from "../../src/templates/shop/domain/Basket.ts"
import { type CatalogSearch, PRODUCTS_PER_PAGE, searchOf } from "../../src/templates/shop/domain/Catalog.ts"
import { priceText } from "../../src/templates/shop/domain/Money.ts"
import type { OrderDetails } from "../../src/templates/shop/domain/Order.ts"
import { leftOf, variantFor } from "../../src/templates/shop/domain/Product.ts"
import { GetBasket } from "../../src/templates/shop/queries/GetBasket.ts"
import { catalogRoute, productHref, ShopRoute } from "../../src/templates/shop/routes.ts"
import { Shop, ShopFixture } from "../../src/templates/shop/services/Shop.ts"
import { sampleProducts } from "../../src/templates/shop/services/seed.ts"
import { AddToBasket, RemoveFromBasket, SetQuantity } from "../../src/templates/shop/writes.ts"

// The shop: what a backend must answer, the URL as the one copy of the filters, and an edit to the
// basket that shows at once and goes back when the shop refuses it.

const run = <A, E>(effect: Effect.Effect<A, E, Shop>, fixture: "sample" | "worst" | "empty" = "sample") =>
	Effect.runPromise(effect.pipe(Effect.provide(Shop.sample.pipe(Layer.provide(Layer.mergeAll(Layer.succeed(SampleLatency, 0), Layer.succeed(ShopFixture, fixture)))))))

const everything: CatalogSearch = searchOf({})
const details: OrderDetails = { name: "Ines Roth", email: "ines@example.com", line1: "4 Mill Lane", city: "Cork", postcode: "T12 X70A", country: "Ireland", delivery: "standard" }

/** Every page of a search, from the first to the last. */
const walk = Effect.fnUntraced(function* (search: CatalogSearch) {
	const shop = yield* Shop
	const pages = [yield* shop.products(search)]
	for (let next = pages[0]?.next; typeof next === "string"; next = pages.at(-1)?.next) pages.push(yield* shop.products(search, next))
	return pages
})

describe("shop: catalog", () => {
	it.each(["featured", "newest", "price-low", "price-high", "name"] as const)("reaches every product once, a page at a time, by %s", (sort) =>
		run(Effect.gen(function* () {
			const pages = yield* walk({ ...everything, sort })
			const found = pages.flatMap((p) => p.products)
			expect(new Set(found.map((p) => p.id)).size).toBe(sampleProducts.length)
			expect(found.length).toBe(sampleProducts.length)
			expect(pages.length).toBeGreaterThan(2)
			expect(pages.slice(0, -1).every((p) => p.products.length === PRODUCTS_PER_PAGE && p.total === found.length)).toBe(true)
			const prices = found.map((p) => p.price)
			if (sort === "price-low") expect(prices).toEqual(prices.toSorted((a, b) => a - b))
			if (sort === "price-high") expect(prices).toEqual(prices.toSorted((a, b) => b - a))
		})))

	it("matches every word, narrows by category, and counts the other categories too", () =>
		run(Effect.gen(function* () {
			const shop = yield* Shop
			const mugs = yield* shop.products(searchOf({ q: " KESTREL  clay " }))
			expect(mugs.products.map((p) => p.id)).toEqual(["kestrel-mug", "kestrel-espresso-cup"])
			const desk = yield* shop.products(searchOf({ q: "clay", category: "desk" }))
			expect(desk.products.every((p) => p.category === "desk")).toBe(true)
			expect(desk.counts.find((c) => c.category === "kitchen")?.count).toBeGreaterThan(0)
			expect(yield* shop.products(searchOf({ q: "no such thing" }))).toMatchObject({ products: [], next: null, total: 0 })
		})))

	it("has something sold out, and nothing at all in an empty shop", async () => {
		expect(sampleProducts.filter((p) => leftOf(p) === 0).map((p) => p.id)).toContain("ridge-vase")
		await run(Effect.gen(function* () {
			expect((yield* (yield* Shop).products(everything)).products).toEqual([])
		}), "empty")
	})
})

describe("shop: URL", () => {
	it("round-trips the words, the category and the sort", () => {
		const route = catalogRoute({ q: "blue & white, 50%", category: "kitchen", sort: "price-low" })
		const url = ShopRoute.print(route)
		expect(Option.getOrUndefined(ShopRoute.parse(url))).toEqual(route)
		expect(Option.getOrUndefined(ShopRoute.parse(productHref("trail-bottle", { color: "clay", size: "500 ml" }))))
			.toMatchObject({ _tag: "Product", params: { id: "trail-bottle" }, search: { color: "clay", size: "500 ml" } })
	})

	it("leaves out what asks for nothing, and drops a value it doesn't know", () => {
		expect(ShopRoute.print(catalogRoute({ q: "  ", sort: "featured" }))).toBe("/")
		expect(Option.getOrUndefined(ShopRoute.parse("/?q=mug&category=garden&sort=cheapest"))).toMatchObject({ _tag: "Catalog", search: { q: "mug" } })
	})

	it("falls back to an option that's in stock", () => {
		const mug = sampleProducts.find((p) => p.id === "long-day-bottle")
		if (mug === undefined) throw new Error("The sample has no Long day bottle.")
		expect(variantFor(mug, { color: "sky", size: "750 ml" })).toMatchObject({ color: "sky", size: "750 ml" })
		expect(variantFor(mug, { color: "tartan" })?.left).toBeGreaterThan(0)
	})
})

describe("shop: basket and orders", () => {
	it("refuses more than are left, says how many, and keeps the basket", () =>
		run(Effect.gen(function* () {
			const shop = yield* Shop
			// others buy two of the three on the page before this asks
			expect(yield* Effect.flip(shop.add("kestrel-mug-slate", 2))).toMatchObject({ _tag: "BasketRefused", reason: "Only 1 left of Kestrel mug in Slate. It isn’t in your basket." })
			yield* shop.add("kestrel-mug-slate", 1)
			expect(yield* Effect.flip(shop.setQuantity("kestrel-mug-slate", 2))).toMatchObject({ reason: "Only 1 left of Kestrel mug in Slate. Your basket still has 1." })
			expect(yield* Effect.flip(shop.add("kestrel-mug-clay", 21))).toMatchObject({ reason: "You can order up to 20 of one thing. It isn’t in your basket." })
			expect((yield* shop.basket).lines).toMatchObject([{ variant: "kestrel-mug-slate", quantity: 1, left: 1, price: 1800 }])
		})))

	it("orders the basket, takes the stock and empties it", () =>
		run(Effect.gen(function* () {
			const shop = yield* Shop
			expect(yield* Effect.flip(shop.placeOrder(details))).toMatchObject({ _tag: "OrderRefused" })
			yield* shop.add("kestrel-mug-clay", 2)
			const order = yield* shop.order(yield* shop.placeOrder(details))
			expect(order.totals).toEqual({ subtotal: 3600, delivery: 500, total: 4100 })
			expect((yield* shop.basket).lines).toEqual([])
			expect((yield* shop.product("kestrel-mug")).variants.find((v) => v.color === "clay")?.left).toBe(22)
			expect(yield* Effect.flip(shop.order("Q-1"))).toMatchObject({ _tag: "OrderNotFound" })
		})))

	it("won't order a line there are too few of", () =>
		run(Effect.gen(function* () {
			const refused = yield* Effect.flip((yield* Shop).placeOrder(details))
			expect(refused).toMatchObject({ _tag: "OrderRefused" })
		}), "worst"))

	it("adds up in whole cents, and writes prices as the reader does", () => {
		expect(totalsOf([{ price: 1999, quantity: 3 }], "standard")).toEqual({ subtotal: 5997, delivery: 500, total: 6497 })
		expect(totalsOf([{ price: FREE_FROM, quantity: 1 }], "standard").delivery).toBe(0)
		expect(totalsOf([{ price: FREE_FROM, quantity: 1 }], "express").delivery).toBe(1200)
		expect(priceText(1999, "en-US")).toBe("$19.99")
		expect(priceText(123456, "de-DE").replaceAll(/\s/gu, " ")).toBe("1.234,56 $")
	})
})

const line = (quantity: number): BasketLine => ({
	variant: "kestrel-mug-slate", product: "kestrel-mug", name: "Kestrel mug", art: "mug", color: { id: "slate", name: "Slate", value: "#5b6b7a" }, size: null, price: 1800, quantity, left: 3,
})

describe("shop: optimistic patches", () => {
	const after = (patches: ReadonlyArray<Query.Patch>, lines: ReadonlyArray<BasketLine>) => Query.applyPatches(patches, GetBasket, {}, { lines }).lines.map((l) => l.quantity)

	it("add a line or to it, set it and take it out", () => {
		expect(after(AddToBasket.make({ line: line(2) }).optimistic, [])).toEqual([2])
		expect(after(AddToBasket.make({ line: line(2) }).optimistic, [line(1)])).toEqual([3])
		expect(after(SetQuantity.make({ variant: "kestrel-mug-slate", quantity: 7 }).optimistic, [line(1)])).toEqual([7])
		expect(after(RemoveFromBasket.make({ variant: "kestrel-mug-slate" }).optimistic, [line(1)])).toEqual([])
	})
})

const LATENCY = 500
const on = (url: string) => Layer.succeed(SampleLatency, LATENCY)
	.pipe(Layer.provideMerge(Router.memory({ routes: ShopRoute, url })))
	.pipe(Layer.provideMerge(TestHost.layer()))
const basketLink = HtmlLocator.role("link", { name: /^Basket/ })
const route = (url: string) => Option.getOrThrow(ShopRoute.parse(url))

layer(on("/products/kestrel-mug?color=slate"), { buildPerTest: true })("shop: adding to the basket", (it) => {
	const start = Effect.gen(function* () {
		const play = yield* HtmlPlay.make(ShopApp, { route: route("/products/kestrel-mug?color=slate") })
		yield* TestClock.adjust(LATENCY)
		yield* play.expect(HtmlLocator.role("button", { name: /^Add to basket/ })).toExist()
		return play
	})

	it.effect("shows it before the shop has answered, and keeps it once it has", () =>
		Effect.gen(function* () {
			const play = yield* start
			yield* play.click(HtmlLocator.role("button", { name: /^Add to basket/ }))
			// no time has passed: this is the patch
			yield* play.expect(basketLink).toHaveText(/1 item/)
			yield* play.expect(Locator.text("1 in your basket", { exact: false })).toExist()
			yield* TestClock.adjust(LATENCY * 3)
			yield* play.expect(basketLink).toHaveText(/1 item/)
			yield* play.expect(HtmlLocator.role("alert")).toBeAbsent()
		}))

	it.effect("takes it back out and says why when the shop refuses", () =>
		Effect.gen(function* () {
			const play = yield* start
			yield* play.type(Locator.attr("inputmode", "numeric"), "2")
			yield* play.click(HtmlLocator.role("button", { name: /^Add to basket/ }))
			yield* play.expect(basketLink).toHaveText(/2 items/)
			yield* TestClock.adjust(LATENCY)
			yield* play.expect(HtmlLocator.role("alert")).toHaveText("Only 1 left of Kestrel mug in Slate. It isn’t in your basket.")
			yield* TestClock.adjust(LATENCY * 2)
			yield* play.expect(Locator.text("in your basket.", { exact: false })).toExist()
			yield* play.expect(basketLink).toHaveText("Basket")
			// the page reads the stock again
			yield* play.expect(Locator.text("Only 1 left")).toExist()
		}))
})

layer(on("/").pipe(Layer.provideMerge(Layer.succeed(SampleOutage, true))), { buildPerTest: true })("shop: unreachable", (it) => {
	it.effect("says so and offers another try", () =>
		Effect.gen(function* () {
			const play = yield* HtmlPlay.make(ShopApp, { route: route("/") })
			yield* TestClock.adjust(LATENCY)
			yield* play.expect(HtmlLocator.role("alert")).toHaveText(/^Couldn’t load the shop\./)
			yield* play.expect(HtmlLocator.role("button", { name: "Try again" })).toExist()
		}))
})
