import { Effect, Layer } from "effect"
import { describe, expect, it } from "vitest"
import { SampleLatency } from "../../src/templates/shared/sample.ts"
import { applyFilters, filtersOf } from "../../src/templates/storefront/domain/Filters.ts"
import { inCollection } from "../../src/templates/storefront/pages/collections/CollectionPage.ts"
import { rebuildVariants, statusUndoId, statusUndoOf } from "../../src/templates/storefront/domain/Products.ts"
import { draftProblems } from "../../src/templates/storefront/domain/Discounts.ts"
import { sampleClock } from "../../src/templates/shared/clock.ts"
import {
	addressProblems, bySize, deliveryOptions, emptyAddress, localDay, normalizePostal, offered, parseMoney, refundAmount, salesByDay, totalsOf, variantFor, withEdits,
} from "../../src/templates/storefront/domain/Shop.ts"
import type { Cart, Product } from "../../src/templates/storefront/domain/Store.ts"
import { variantSetOf } from "../../src/templates/storefront/components/ProductOptions.ts"
import { StoreRoute } from "../../src/templates/storefront/routes.ts"
import { Store, type StoreFixture, StoreFixtureRef, StoreTimeZone } from "../../src/templates/storefront/services/Store.ts"

// the sample time, as the services read it
const sampleMillis = () => Effect.runSync(sampleClock)

// The shop's sample service, checked as a backend would be: the catalog, a bag that can't hold more
// than there is, codes with their rules, an order that takes the stock, and the merchant's fulfill,
// refund and cancel. Then the pure pieces the pages lean on: filters, the optimistic bag, addresses
// by country, totals and the variant grid.

const run = <A, E>(effect: Effect.Effect<A, E, Store>, fixture: StoreFixture = "sample") =>
	Effect.runPromise(effect.pipe(Effect.provide(Store.sample.pipe(Layer.provide(Layer.mergeAll(Layer.succeed(SampleLatency, 0), Layer.succeed(StoreFixtureRef, fixture)))))))

const address = { name: "Lucía Romero", line1: "2210 SE Ankeny St", line2: "", city: "Portland", region: "OR", postal: "97214", country: "US", phone: "" }

describe("storefront: sample Store service", () => {
	it("sells 40 products, each with a variant for sale, believable prices and reviews", () =>
		run(Effect.gen(function* () {
			const store = yield* Store
			const catalog = yield* store.catalog
			expect(catalog.length).toBe(40)
			expect(new Set(catalog.map((p) => p.handle)).size).toBe(40)
			for (const p of catalog) {
				expect(offered(p).length).toBeGreaterThan(0)
				for (const v of p.variants) expect(v.price).toBeGreaterThan(1000)
			}
			// some sell out entirely, some colors sell out, some products have no reviews yet
			expect(catalog.some((p) => offered(p).every((v) => v.stock === 0))).toBe(true)
			expect(catalog.some((p) => p.reviews === 0)).toBe(true)
			const detail = yield* store.product("everyday-crew-tee")
			expect(detail.histogram.reduce((a, b) => a + b, 0)).toBe(detail.reviews.length)
			expect(detail.related.length).toBe(4)
			expect((yield* Effect.flip(store.product("no-such-thing")))._tag).toBe("StoreNotFound")
		})))

	it("adds to the bag, merges the same variant, and refuses more than there is", () =>
		run(Effect.gen(function* () {
			const store = yield* Store
			const tee = (yield* store.product("everyday-crew-tee")).product
			const low = tee.variants.find((v) => v.stock >= 2 && v.stock <= 3) ?? tee.variants.find((v) => v.stock >= 2 && v.stock < 10)!
			yield* store.editCart({ _tag: "Add", variant: low.id, quantity: 1 })
			const cart = yield* store.editCart({ _tag: "Add", variant: low.id, quantity: 1 })
			expect(cart.lines).toHaveLength(1)
			expect(cart.lines[0]!.quantity).toBe(2)
			const refused = yield* Effect.flip(store.editCart({ _tag: "Set", variant: low.id, quantity: low.stock + 1 }))
			expect(refused.reason).toContain(`Only ${low.stock} left`)
			const soldOut = tee.variants.find((v) => v.stock === 0)!
			expect((yield* Effect.flip(store.editCart({ _tag: "Add", variant: soldOut.id, quantity: 1 }))).reason).toContain("sold out")
			// a removal and its undo put the line back where it was
			const other = (yield* store.catalog).find((p) => p.kind === "mug")!.variants[0]!
			yield* store.editCart({ _tag: "Add", variant: other.id, quantity: 1 })
			const before = (yield* store.cart).lines.map((l) => l.variant)
			yield* store.editCart({ _tag: "Remove", variant: before[1]! })
			yield* store.editCart({ _tag: "Restore", variant: before[1]!, quantity: 2, index: 1 })
			expect((yield* store.cart).lines.map((l) => l.variant)).toEqual(before)
		})))

	it("applies a code with its rules, and says why one doesn't apply", () =>
		run(Effect.gen(function* () {
			const store = yield* Store
			const mug = (yield* store.catalog).find((p) => p.kind === "mug")!.variants[0]!
			yield* store.editCart({ _tag: "Add", variant: mug.id, quantity: 1 })
			expect((yield* Effect.flip(store.applyPromo("nope"))).reason).toContain("isn’t valid")
			expect((yield* Effect.flip(store.applyPromo("summer25"))).reason).toBe("That code has expired.")
			expect((yield* Effect.flip(store.applyPromo("friends15"))).reason).toBe("That code has been used up.")
			expect((yield* Effect.flip(store.applyPromo("take20"))).reason).toContain("subtotal of $120")
			const cart = yield* store.applyPromo(" welcome10 ")
			expect(cart.promo).toMatchObject({ code: "WELCOME10", kind: "percent", value: 10, problem: null })
		})))

	it("places an order: takes the stock, clears the bag and records the payment as authorized, not charged", () =>
		run(Effect.gen(function* () {
			const store = yield* Store
			const p = (yield* store.catalog).find((x) => x.kind === "tote")!
			const v = offered(p).find((x) => x.stock > 2)!
			yield* store.editCart({ _tag: "Add", variant: v.id, quantity: 2 })
			expect((yield* Effect.flip(store.placeOrder({ email: "maya@example.com", address, delivery: "overnight", marketing: false }))).reason).toBe("Choose a delivery option.")
			const order = yield* store.placeOrder({ email: "maya@example.com", address, delivery: "standard", marketing: false })
			expect(order).toMatchObject({ payment: "authorized", fulfillment: "unfulfilled", subtotal: v.price * 2 })
			expect(order.total).toBe(order.subtotal + order.shipping + order.tax)
			expect((yield* store.cart).lines).toHaveLength(0)
			expect((yield* store.productById(p.id)).variants.find((x) => x.id === v.id)!.stock).toBe(v.stock - 2)
			expect((yield* store.myOrders)[0]!.id).toBe(order.id)
			expect((yield* Effect.flip(store.placeOrder({ email: "maya@example.com", address, delivery: "standard", marketing: false }))).reason).toBe("Your bag is empty.")
		})))

	it("fulfills, moves an order along, refunds by unit and never past what was paid", () =>
		run(Effect.gen(function* () {
			const store = yield* Store
			const open = (yield* store.orders).find((o) => o.fulfillment === "unfulfilled" && o.payment === "paid")!
			expect((yield* Effect.flip(store.fulfill(open.id, { carrier: "Parcelway", number: " ", notify: true }))).reason).toBe("Enter the tracking number.")
			const fulfilled = yield* store.fulfill(open.id, { carrier: "Parcelway", number: "1Z999", notify: true })
			expect(fulfilled).toMatchObject({ fulfillment: "fulfilled", tracking: { carrier: "Parcelway", number: "1Z999" } })
			expect((yield* store.advance(open.id)).fulfillment).toBe("in_transit")
			expect((yield* store.advance(open.id)).fulfillment).toBe("delivered")
			expect((yield* Effect.flip(store.advance(open.id))).reason).toContain("can’t move on")
			const line = open.lines[0]!
			const one = yield* store.refund(open.id, { lines: [{ variant: line.variant, quantity: 1 }], shipping: false, restock: false, reason: "Damaged" })
			expect(one.refunded).toBe(refundAmount(open, [{ variant: line.variant, quantity: 1 }], false))
			expect(one.payment).toBe(one.refunded >= one.total ? "refunded" : "partially_refunded")
			expect((yield* Effect.flip(store.refund(open.id, { lines: [{ variant: line.variant, quantity: line.quantity }], shipping: false, restock: false, reason: "" }))).reason).toContain("can still be refunded")
			expect(one.events[0]).toMatchObject({ kind: "refunded" })
		})))

	it("cancels an order that hasn't shipped and puts its units back", () =>
		run(Effect.gen(function* () {
			const store = yield* Store
			const open = (yield* store.orders).find((o) => o.fulfillment === "unfulfilled")!
			const line = open.lines[0]!
			const before = (yield* store.productById(line.product)).variants.find((v) => v.id === line.variant)!.stock
			const canceled = yield* store.cancel(open.id, true)
			expect(canceled.fulfillment).toBe("canceled")
			expect((yield* store.productById(line.product)).variants.find((v) => v.id === line.variant)!.stock).toBe(before + line.quantity)
			expect((yield* Effect.flip(store.cancel(open.id, true))).reason).toContain("Only an order that hasn’t shipped")
		})))

	it("saves a product's variants, refuses a handle in use, and hides a draft from the shop", () =>
		run(Effect.gen(function* () {
			const store = yield* Store
			const tee = (yield* store.product("everyday-crew-tee")).product
			const draft = { title: tee.title, handle: "heavyweight-pocket-tee", description: "", status: "active" as const, kind: tee.kind, sizes: tee.sizes, colors: tee.colors, variants: tee.variants, media: [], cost: null, tags: [], seo: tee.seo }
			expect((yield* Effect.flip(store.saveProduct(tee.id, draft))).reason).toContain("already uses")
			yield* store.saveProduct(tee.id, { ...draft, handle: tee.handle, status: "draft" })
			expect((yield* store.catalog).some((p) => p.id === tee.id)).toBe(false)
			expect((yield* Effect.flip(store.product(tee.handle)))._tag).toBe("StoreNotFound")
		})))

	it("starts from a 30-line bag and a product with a dozen colors in the stress case, and from nothing when empty", () =>
		Promise.all([
			run(Effect.gen(function* () {
				const store = yield* Store
				expect((yield* store.cart).lines).toHaveLength(30)
				expect((yield* store.catalog).some((p) => p.colors.length === 12 && p.title.length > 100)).toBe(true)
			}), "worst"),
			run(Effect.gen(function* () {
				const store = yield* Store
				expect(yield* store.catalog).toHaveLength(0)
				expect((yield* store.dashboard).days.every((d) => d.orders === 0)).toBe(true)
			}), "empty"),
		]))
})

describe("storefront: pure pieces", () => {
	const catalog = (): Promise<ReadonlyArray<Product>> => run(Effect.flatMap(Store, (s) => s.catalog))

	it("filters by size, color, price and stock, and sorts", async () => {
		const products = await catalog()
		const route = StoreRoute.Collection({ params: { id: "apparel" }, search: { sort: "price-asc", page: 1, size: "M", color: "Sage,Clay", max: 60, stock: "1" } })
		const f = filtersOf(route.search)
		expect(f).toMatchObject({ sizes: ["M"], colors: ["Sage", "Clay"], max: 60, stock: true })
		const apparel = inCollection(products, { id: "apparel", title: "", blurb: "", kinds: ["tee", "sweater", "beanie", "cap"], cover: { kind: "tee", color: "Bone" } }, "apparel", new Date(sampleMillis()).toISOString())
		const shown = applyFilters(apparel, f, "price-asc")
		expect(shown.length).toBeGreaterThan(0)
		for (const p of shown) expect(offered(p).some((v) => v.size === "M" && (v.color === "Sage" || v.color === "Clay") && v.price <= 6000 && v.stock > 0)).toBe(true)
		expect(shown.map((p) => p.variants[0]!.price)).toEqual([...shown.map((p) => p.variants[0]!.price)].sort((a, b) => a - b))
		expect(applyFilters(apparel, { ...f, q: "zzz" }, "featured")).toHaveLength(0)
	})

	it("lays edits on the bag before the server answers", async () => {
		const products = await catalog()
		const mug = products.find((p) => p.kind === "mug")!.variants[0]!
		const cart: Cart = { lines: [], promo: null }
		const added = withEdits(cart, [{ _tag: "Add", variant: mug.id, quantity: 2 }, { _tag: "Add", variant: mug.id, quantity: 1 }], products)
		expect(added.lines.map((l) => l.quantity)).toEqual([3])
		expect(withEdits(added, [{ _tag: "Remove", variant: mug.id }], products).lines).toHaveLength(0)
	})

	it("asks each country for its own address fields", () => {
		expect(addressProblems({ ...address, postal: "9721" })).toEqual({ postal: "Enter a zip code like 97214." })
		expect(addressProblems({ ...emptyAddress("GB"), name: "A", line1: "1 Lane", city: "London", postal: "SW1A 1AA" })).toEqual({})
		expect(addressProblems({ ...emptyAddress("JP"), name: "A", line1: "1-2-3", city: "Shibuya", postal: "150-0001" })).toEqual({ region: "Choose a prefecture." })
		expect(addressProblems({ ...emptyAddress("IE"), name: "A", line1: "1 Quay", city: "Dublin" })).toEqual({})
		expect(normalizePostal("JP", "1500001")).toBe("150-0001")
		expect(normalizePostal("CA", "k1a0b1")).toBe("K1A 0B1")
	})

	it("adds tax on top in the US and counts it inside the price in the UK", () => {
		const lines = [{ price: 5000, quantity: 2 }]
		const us = totalsOf(lines, null, deliveryOptions("US", 10_000)[0]!, "US")
		expect(us).toMatchObject({ subtotal: 10_000, shipping: 0, taxIncluded: false })
		expect(us.total).toBe(10_000 + us.tax!)
		const gb = totalsOf(lines, { kind: "percent", value: 10 }, deliveryOptions("GB", 10_000)[0]!, "GB")
		expect(gb).toMatchObject({ discount: 1000, shipping: 2200, taxIncluded: true, total: 9000 + 2200 })
		expect(totalsOf(lines, { kind: "shipping", value: 0 }, deliveryOptions("CA", 10_000)[0]!, "CA").shipping).toBe(0)
	})

	it("reads money as typed, orders sizes, and finds a variant by size and color", async () => {
		expect([parseMoney("48"), parseMoney("$1,200.5"), parseMoney("4.999"), parseMoney("")]).toEqual([4800, 120_050, null, null])
		expect(["XL", "8 oz", "S", "14 oz", "M"].sort(bySize)).toEqual(["S", "M", "XL", "8 oz", "14 oz"])
		const tee = (await catalog()).find((p) => p.handle === "everyday-crew-tee")!
		expect(variantFor(tee, "M", "Sage")).toMatchObject({ size: "M", color: "Sage" })
		expect(variantFor(tee, null, "Sage")).toBeUndefined()
	})

	it("hands the kit's picker color then size, with no size to pick in One size", async () => {
		const products = await catalog()
		const tee = variantSetOf(products.find((p) => p.handle === "everyday-crew-tee")!)
		expect(tee.options.map((o) => o.name)).toEqual(["Color", "Size"])
		expect(tee.variants[0]!.values).toHaveLength(2)
		const beanie = variantSetOf(products.find((p) => p.handle === "ribbed-merino-beanie")!)
		expect(beanie.options.map((o) => o.name)).toEqual(["Color"])
		expect(beanie.variants.every((v) => v.values.length === 1)).toBe(true)
	})

	it("keeps each variant row when sizes or colors change, and adds new pairs at the price given", () => {
		const v = (size: string, color: string, price: number) => ({ id: `${size}-${color}`, sku: "", size, color, price, compareAt: null, stock: 4, offered: true })
		const rows = rebuildVariants([v("S", "Ink", 3400), v("M", "Ink", 3600)], ["S", "M", "L"], ["Ink", "Sage"], 3400)
		expect(rows.map((r) => `${r.color}/${r.size}`)).toEqual(["Ink/S", "Ink/M", "Ink/L", "Sage/S", "Sage/M", "Sage/L"])
		expect(rows[1]).toMatchObject({ id: "M-Ink", price: 3600, stock: 4 })
		expect(rows[2]).toMatchObject({ id: "", price: 3400, stock: 0 })
	})

	it("counts a late-evening order on the merchant's day, not UTC's", () => {
		// 9:30 PM in Los Angeles on Dec 1 is 05:30 UTC on Dec 2
		const order = { placedAt: "2026-12-02T05:30:00.000Z", total: 4800, refunded: 0, fulfillment: "unfulfilled" as const }
		expect(localDay(order.placedAt, "America/Los_Angeles")).toBe("2026-12-01")
		const days = salesByDay([order], "2026-12-01", "America/Los_Angeles", 7)
		expect(days.at(-1)).toEqual({ date: "2026-12-01", sales: 4800, orders: 1 })
		expect(days.map((d) => d.date)).not.toContain("2026-12-02")
		expect(salesByDay([order], "2026-12-02", "UTC", 7).at(-1)).toMatchObject({ date: "2026-12-02", orders: 1 })
	})

	it("ends the dashboard on the reader's today", () =>
		Effect.runPromise(Effect.gen(function* () {
			const store = yield* Store
			const zone = "Pacific/Kiritimati"
			const days = (yield* store.dashboard).days
			expect(days.at(-1)!.date).toBe(localDay(new Date(sampleMillis()).toISOString(), zone))
		}).pipe(Effect.provide(Store.sample.pipe(Layer.provide(Layer.mergeAll(Layer.succeed(SampleLatency, 0), Layer.succeed(StoreTimeZone, "Pacific/Kiritimati"))))))))

	it("checks a new discount code before it's sent", () => {
		const draft = { code: "W", kind: "percent", value: "120", min: "abc", limit: "1.5", ends: "", tried: true }
		expect(Object.keys(draftProblems(draft)).sort()).toEqual(["code", "limit", "min", "value"])
		expect(draftProblems({ ...draft, code: "WINTER20", value: "20", min: "", limit: "" })).toEqual({})
	})

	it("remembers each product's status before a change, so Undo puts each back", () => {
		const id = statusUndoId(3, [{ id: "p1", status: "active" }, { id: "p2", status: "draft" }, { id: "p3", status: "active" }])
		expect(statusUndoOf(id)).toEqual([{ status: "active", ids: ["p1", "p3"] }, { status: "draft", ids: ["p2"] }])
		expect(statusUndoOf("removed:0:1:v1")).toEqual([])
	})
})
