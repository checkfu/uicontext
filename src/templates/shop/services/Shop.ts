import { Context, Effect, Layer, Ref } from "effect"
import { read, sampleFixture, sampleTime, type Unreachable } from "../../shared/sample.ts"
import { sampleClock } from "../../shared/clock.ts"
import { addLine, type Basket, BasketRefused, MOST, optionsOf, quantityOf, removeLine, setQuantity, totalsOf } from "../domain/Basket.ts"
import { type CatalogPage, catalogPage, type CatalogSearch } from "../domain/Catalog.ts"
import { type Order, type OrderDetails, OrderNotFound, OrderRefused } from "../domain/Order.ts"
import { type Product, ProductNotFound } from "../domain/Product.ts"
import { rush, sampleProducts, worstLines, worstProducts } from "./seed.ts"

// Every read and write the shop makes goes through this service. Queries and Commands capture it; no
// page names it. To use your backend, implement `Shop` over your API and point `ShopLive` at your Layer.

/** Which sample the in-memory service starts from; tests provide `Layer.succeed(ShopFixture, "worst")`. */
export const ShopFixture: Context.Reference<"sample" | "worst" | "empty"> = Context.Reference<"sample" | "worst" | "empty">("shop/ShopFixture", {
	defaultValue: () => "sample",
})

export class Shop extends Context.Service<Shop, {
	/** the page of products after the cursor `after`, or the first */
	readonly products: (search: CatalogSearch, after?: string) => Effect.Effect<CatalogPage, Unreachable>
	readonly product: (id: string) => Effect.Effect<Product, ProductNotFound | Unreachable>
	/** the lines at today's prices, with what's left of each */
	readonly basket: Effect.Effect<Basket, Unreachable>
	/** refuses more than are left; the basket doesn't hold stock back */
	readonly add: (variant: string, quantity: number) => Effect.Effect<void, BasketRefused | Unreachable>
	readonly setQuantity: (variant: string, quantity: number) => Effect.Effect<void, BasketRefused | Unreachable>
	readonly remove: (variant: string) => Effect.Effect<void, Unreachable>
	/** orders what's in the basket, empties it, and answers with the order's id */
	readonly placeOrder: (details: OrderDetails) => Effect.Effect<string, OrderRefused | Unreachable>
	readonly order: (id: string) => Effect.Effect<Order, OrderNotFound | Unreachable>
}>()("shop/Shop") {
	/**
	 * The sample shop, answering after a short wait so loading states and optimistic edits show.
	 * `ShopFixture`, or in development `?fixture=worst` or `?fixture=empty` in the page's URL, starts
	 * from the stress case or a shop with nothing in it. The basket and orders last until the page reloads.
	 */
	static readonly sample = Layer.effect(Shop, Effect.gen(function* () {
		const time = yield* sampleTime
		const fixture = sampleFixture() ?? (yield* Effect.service(ShopFixture))
		const products = yield* Ref.make<ReadonlyArray<Product>>((fixture === "empty" ? [] : fixture === "worst" ? worstProducts : sampleProducts).map((p) => ({ ...p, added: time.instant(p.added) })))
		const basket = yield* Ref.make<Basket>({ lines: fixture === "worst" ? worstLines : [] })
		const orders = yield* Ref.make<ReadonlyArray<Order>>([])
		const rushed = yield* Ref.make<Readonly<Record<string, number>>>(rush)

		const setLeft = (left: (variant: string, was: number) => number) => Ref.update(products, (all) => all.map((p) => ({ ...p, variants: p.variants.map((v) => ({ ...v, left: left(v.id, v.left) })) })))
		const find = Effect.fnUntraced(function* (id: string) {
			// other shoppers got there first: the stock falls as the basket asks for it
			const to = (yield* Ref.get(rushed))[id]
			if (to !== undefined) {
				yield* Ref.update(rushed, (all) => Object.fromEntries(Object.entries(all).filter(([variant]) => variant !== id)))
				yield* setLeft((variant, was) => (variant === id ? to : was))
			}
			for (const product of yield* Ref.get(products)) {
				const variant = product.variants.find((v) => v.id === id)
				const color = product.colors.find((c) => c.id === variant?.color)
				if (variant !== undefined && color !== undefined) return { variant, line: { variant: id, product: product.id, name: product.name, art: product.art, color, size: variant.size, price: product.price, left: variant.left } }
			}
			return yield* Effect.fail(new BasketRefused({ reason: "We don’t sell this any more." }))
		})
		/** Whether `wanted` of a variant can be in the basket, and if not, why. */
		const check = Effect.fnUntraced(function* (id: string, wanted: number) {
			const { variant, line } = yield* find(id)
			const had = quantityOf(yield* Ref.get(basket), id)
			const what = `${line.name} in ${optionsOf(line)}`
			const still = had === 0 ? "It isn’t in your basket." : `Your basket still has ${had}.`
			if (wanted > had && wanted > variant.left) {
				return yield* Effect.fail(new BasketRefused({ reason: variant.left === 0 ? `${what} has just sold out. ${still}` : `Only ${variant.left} left of ${what}. ${still}` }))
			}
			if (wanted > MOST) return yield* Effect.fail(new BasketRefused({ reason: `You can order up to ${MOST} of one thing. ${still}` }))
			return line
		})
		const stocked = Effect.gen(function* () {
			const left = new Map((yield* Ref.get(products)).flatMap((p) => p.variants.map((v) => [v.id, v.left] as const)))
			return { lines: (yield* Ref.get(basket)).lines.map((l) => ({ ...l, left: left.get(l.variant) ?? 0 })) }
		})

		return Shop.of({
			products: (search, after) => read(Effect.map(Ref.get(products), (all) => catalogPage(all, search, after))),
			product: (id) => read(Effect.flatMap(Ref.get(products), (all) => {
				const found = all.find((p) => p.id === id)
				return found === undefined ? Effect.fail(new ProductNotFound({ id })) : Effect.succeed(found)
			})),
			basket: read(stocked),
			add: (variant, quantity) => read(Effect.gen(function* () {
				const line = yield* check(variant, quantityOf(yield* Ref.get(basket), variant) + quantity)
				yield* Ref.update(basket, (b) => addLine(b, { ...line, quantity }))
			})),
			setQuantity: (variant, quantity) => read(Effect.gen(function* () {
				yield* check(variant, quantity)
				yield* Ref.update(basket, (b) => setQuantity(b, variant, quantity))
			})),
			remove: (variant) => read(Ref.update(basket, (b) => removeLine(b, variant))),
			placeOrder: (details) => read(Effect.gen(function* () {
				const { lines } = yield* stocked
				if (lines.length === 0) return yield* Effect.fail(new OrderRefused({ reason: "Your basket is empty, so there’s nothing to order." }))
				const short = lines.find((l) => l.quantity > l.left)
				if (short !== undefined) {
					const what = `${short.name} in ${optionsOf(short)}`
					return yield* Effect.fail(new OrderRefused({ reason: short.left === 0 ? `${what} has sold out. Take it out of your basket, then order again.` : `Only ${short.left} left of ${what}. Change how many you want, then order again.` }))
				}
				const placed = yield* Ref.get(orders)
				const order: Order = { id: `Q-${10_482 + placed.length}`, placed: new Date(yield* sampleClock).toISOString(), lines, details, totals: totalsOf(lines, details.delivery) }
				yield* Ref.set(orders, [...placed, order])
				yield* setLeft((variant, was) => was - (lines.find((l) => l.variant === variant)?.quantity ?? 0))
				yield* Ref.set(basket, { lines: [] })
				return order.id
			})),
			order: (id) => read(Effect.flatMap(Ref.get(orders), (all) => {
				const found = all.find((o) => o.id === id)
				return found === undefined ? Effect.fail(new OrderNotFound({ id })) : Effect.succeed(found)
			})),
		})
	}))
}

/** The Layer every query and Command uses. Point it at your own implementation. */
export const ShopLive = Shop.sample
