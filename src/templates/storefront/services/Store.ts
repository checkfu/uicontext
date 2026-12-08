import { Context, Effect, Layer, Ref } from "effect"
import { sampleClock, timeZone } from "../../shared/clock.ts"
import { read, roundTrip, sampleFixture, sampleTime, type Unreachable } from "../../shared/sample.ts"
import { deliveryOptions, discountLabel, discountProblem, localDay, refundAmount, returnable, salesByDay, shippingRefunded, subtotalOf, totalsOf } from "../domain/Shop.ts"
import {
	type Address,
	type Cart,
	type CartEdit,
	type CartLine,
	type Collection,
	type Customer,
	type Dashboard,
	type Discount,
	type NewDiscount,
	type Order,
	type OrderEvent,
	type PlaceOrder,
	type Product,
	type ProductDetail,
	type ProductDraft,
	type RefundRequest,
	type ReturnReason,
	type ReturnRequest,
	type SavedAddress,
	StoreNotFound,
	StoreRefused,
} from "../domain/Store.ts"
import { emptyState, seedState, shopper, staff, type StoreState, worstState } from "./seed.ts"
import { formatCount } from "../../../domain/Format.ts"

// Every read and write the shop makes goes through this service: the shopper's catalog, cart,
// checkout and account, and the merchant's orders, products, customers and discounts. Queries and
// Commands capture it; no page names it. To use your backend, implement `Store` (your commerce
// platform's API, your own server) and point `StoreLive` at your Layer.
//
// The card never reaches this service. `placeOrder` takes the contact, address and delivery; your
// payment provider's element confirms the payment on the page and your backend ties the two
// together. The sample records the order as authorized, and never says a card was charged.

export type StoreFixture = "sample" | "worst" | "empty"

/** Which sample the in-memory service starts from; tests provide `Layer.succeed(StoreFixtureRef, "worst")`. */
export const StoreFixtureRef: Context.Reference<StoreFixture> = Context.Reference<StoreFixture>("store/StoreFixture", { defaultValue: () => "sample" })

/** The time zone days are counted in; the reader's by default. Tests pin it. */
export const StoreTimeZone: Context.Reference<string> = Context.Reference<string>("store/StoreTimeZone", { defaultValue: () => timeZone })

export interface Fulfill { readonly carrier: string; readonly number: string; readonly notify: boolean }

export class Store extends Context.Service<Store, {
	// the shop
	readonly catalog: Effect.Effect<ReadonlyArray<Product>, Unreachable>
	readonly collections: Effect.Effect<ReadonlyArray<Collection>, Unreachable>
	readonly product: (handle: string) => Effect.Effect<ProductDetail, StoreNotFound | Unreachable>
	readonly cart: Effect.Effect<Cart, Unreachable>
	readonly editCart: (edit: CartEdit) => Effect.Effect<Cart, StoreRefused>
	readonly applyPromo: (code: string) => Effect.Effect<Cart, StoreRefused>
	readonly removePromo: Effect.Effect<Cart>
	readonly placeOrder: (order: PlaceOrder) => Effect.Effect<Order, StoreRefused>
	// the shopper's account
	readonly myOrders: Effect.Effect<ReadonlyArray<Order>, Unreachable>
	readonly myOrder: (id: string) => Effect.Effect<Order, StoreNotFound | Unreachable>
	readonly addresses: Effect.Effect<ReadonlyArray<SavedAddress>, Unreachable>
	readonly saveAddress: (address: { readonly id: string | null; readonly label: string; readonly address: Address; readonly isDefault: boolean }) => Effect.Effect<SavedAddress, StoreRefused>
	readonly deleteAddress: (id: string) => Effect.Effect<void>
	readonly returns: Effect.Effect<ReadonlyArray<ReturnRequest>, Unreachable>
	readonly requestReturn: (request: { readonly order: string; readonly lines: ReadonlyArray<{ readonly variant: string; readonly quantity: number }>; readonly reason: ReturnReason }) => Effect.Effect<ReturnRequest, StoreRefused>
	// the merchant
	readonly dashboard: Effect.Effect<Dashboard, Unreachable>
	readonly products: Effect.Effect<ReadonlyArray<Product>, Unreachable>
	readonly productById: (id: string) => Effect.Effect<Product, StoreNotFound | Unreachable>
	readonly saveProduct: (id: string | null, draft: ProductDraft) => Effect.Effect<Product, StoreRefused>
	readonly setProductStatus: (id: string, status: Product["status"]) => Effect.Effect<void, StoreNotFound>
	readonly orders: Effect.Effect<ReadonlyArray<Order>, Unreachable>
	readonly order: (id: string) => Effect.Effect<Order, StoreNotFound | Unreachable>
	readonly fulfill: (id: string, how: Fulfill) => Effect.Effect<Order, StoreRefused>
	/** moves a fulfilled order along: in transit, then delivered */
	readonly advance: (id: string) => Effect.Effect<Order, StoreRefused>
	readonly refund: (id: string, request: RefundRequest) => Effect.Effect<Order, StoreRefused>
	readonly cancel: (id: string, restock: boolean) => Effect.Effect<Order, StoreRefused>
	readonly addNote: (id: string, text: string) => Effect.Effect<Order, StoreRefused>
	readonly customers: Effect.Effect<ReadonlyArray<Customer>, Unreachable>
	readonly discounts: Effect.Effect<ReadonlyArray<Discount>, Unreachable>
	readonly createDiscount: (discount: NewDiscount) => Effect.Effect<Discount, StoreRefused>
	readonly setDiscountActive: (id: string, active: boolean) => Effect.Effect<void, StoreNotFound>
	readonly deleteDiscount: (id: string) => Effect.Effect<void>
}>()("store/Store") {
	/**
	 * An in-memory shop with a short delay on every call. It enforces what a real backend would: a
	 * cart can't hold more than there is, an order takes the stock, and a refund can't exceed what
	 * was paid. `StoreFixtureRef`, or in development `?fixture=worst` or `?fixture=empty` in the
	 * page's URL, starts from the stress case or an empty shop instead.
	 */
	static readonly sample = Layer.effect(Store, Effect.gen(function* () {
		const time = yield* sampleTime
		const fixture = sampleFixture() ?? (yield* Effect.service(StoreFixtureRef))
		const state = yield* Ref.make<StoreState>(fixture === "worst" ? worstState(time) : fixture === "empty" ? emptyState() : seedState(time))
		const ids = yield* Ref.make(0)
		const now = Effect.map(sampleClock, (ms) => new Date(ms).toISOString())
		const freshId = (prefix: string) => Effect.map(Ref.updateAndGet(ids, (n) => n + 1), (n) => `${prefix}-${n}`)
		const get = Ref.get(state)
		const update = (f: (s: StoreState) => StoreState) => Ref.update(state, f)

		const variantOf = (s: StoreState, id: string) => {
			for (const product of s.products) {
				const variant = product.variants.find((v) => v.id === id)
				if (variant !== undefined) return { product, variant }
			}
			return undefined
		}
		const describe = (v: { readonly size: string | null; readonly color: string | null }) => [v.color, v.size].filter(Boolean).join(", ")

		/** The cart as the shopper sees it: today's prices and stock, and whether the code still applies. */
		const readCart = (s: StoreState, today: string): Cart => {
			const lines: Array<CartLine> = []
			for (const line of s.cart.lines) {
				const found = variantOf(s, line.variant)
				if (found === undefined) continue
				lines.push({ ...line, price: found.variant.price, compareAt: found.variant.compareAt, stock: found.variant.stock, title: found.product.title, handle: found.product.handle })
			}
			const promo = s.cart.promo
			if (promo === null) return { lines, promo: null }
			const discount = s.discounts.find((d) => d.code === promo.code)
			return { lines, promo: { ...promo, problem: discountProblem(discount, subtotalOf(lines), today) } }
		}
		const zone = yield* Effect.service(StoreTimeZone)
		// "today" is the reader's calendar day: codes end and the dashboard's days turn over at their midnight
		const today = Effect.map(now, (iso) => localDay(iso, zone))
		const cartNow = Effect.gen(function* () { return readCart(yield* get, yield* today) })

		const findOrder = (id: string) => Effect.flatMap(get, (s) => {
			const order = s.orders.find((o) => o.id === id || o.number === id || o.number === `#${id}`)
			return order === undefined ? Effect.fail(new StoreNotFound({ what: "order" })) : Effect.succeed(order)
		})
		const event = (kind: OrderEvent["kind"], text: string, by: string | null) => Effect.gen(function* () {
			return { id: yield* freshId("ev"), at: yield* now, kind, text, by } satisfies OrderEvent
		})
		const saveOrder = (order: Order) => update((s) => ({ ...s, orders: s.orders.map((o) => (o.id === order.id ? order : o)) }))
		const refuseMissing = <A>(effect: Effect.Effect<A, StoreNotFound>) => Effect.mapError(effect, () => new StoreRefused({ reason: "This order no longer exists." }))
		const restockLines = (s: StoreState, lines: ReadonlyArray<{ readonly variant: string; readonly quantity: number }>): StoreState => ({
			...s,
			products: s.products.map((p) => ({ ...p, variants: p.variants.map((v) => {
				const back = lines.filter((l) => l.variant === v.id).reduce((n, l) => n + l.quantity, 0)
				return back === 0 ? v : { ...v, stock: v.stock + back }
			}) })),
		})

		return Store.of({
			catalog: read(Effect.map(get, (s) => s.products.filter((p) => p.status === "active"))),
			collections: read(Effect.map(get, (s) => s.collections)),
			product: (handle) => read(Effect.gen(function* () {
				const s = yield* get
				const product = s.products.find((p) => p.handle === handle && p.status === "active")
				if (product === undefined) return yield* new StoreNotFound({ what: "product" })
				const reviews = s.reviews.filter((r) => r.product === product.id)
				const histogram = [5, 4, 3, 2, 1].map((stars) => reviews.filter((r) => r.rating === stars).length)
				// related: the same kind first, then what's bought with it
				const related = s.products
					.filter((p) => p.id !== product.id && p.status === "active")
					.sort((a, b) => Number(b.kind === product.kind) - Number(a.kind === product.kind) || b.reviews - a.reviews)
					.slice(0, 4)
				return { product, reviews, histogram, related }
			})),
			cart: read(cartNow),
			editCart: (edit) => roundTrip(Effect.gen(function* () {
				const s = yield* get
				const found = variantOf(s, edit.variant)
				if (found === undefined) return yield* new StoreRefused({ reason: "That item is no longer sold." })
				const { product, variant } = found
				const existing = s.cart.lines.find((l) => l.variant === edit.variant)
				const name = [product.title, describe(variant)].filter(Boolean).join(" in ")
				let lines: ReadonlyArray<CartLine>
				switch (edit._tag) {
					case "Remove":
						lines = s.cart.lines.filter((l) => l.variant !== edit.variant)
						break
					case "Add":
					case "Set":
					case "Restore": {
						const quantity = edit._tag === "Add" ? (existing?.quantity ?? 0) + edit.quantity : edit.quantity
						if (quantity < 1) return yield* new StoreRefused({ reason: "Choose at least one." })
						if (variant.stock === 0) return yield* new StoreRefused({ reason: `${name} just sold out.` })
						if (quantity > variant.stock) return yield* new StoreRefused({ reason: `Only ${variant.stock} left of ${name}${existing === undefined ? "" : `; you have ${existing.quantity} in your bag`}.` })
						if (quantity > 99) return yield* new StoreRefused({ reason: "You can order up to 99 of one item." })
						const line: CartLine = {
							variant: variant.id, product: product.id, handle: product.handle, title: product.title, kind: product.kind, size: variant.size, color: variant.color,
							price: variant.price, compareAt: variant.compareAt, quantity, stock: variant.stock,
						}
						if (existing !== undefined) lines = s.cart.lines.map((l) => (l.variant === edit.variant ? line : l))
						else if (edit._tag === "Restore") lines = [...s.cart.lines.slice(0, edit.index), line, ...s.cart.lines.slice(edit.index)]
						else lines = [line, ...s.cart.lines]
					}
				}
				yield* update((st) => ({ ...st, cart: { ...st.cart, lines } }))
				return yield* cartNow
			})),
			applyPromo: (code) => roundTrip(Effect.gen(function* () {
				const s = yield* get
				const wanted = code.trim().toUpperCase()
				if (wanted === "") return yield* new StoreRefused({ reason: "Enter a code." })
				const discount = s.discounts.find((d) => d.code === wanted)
				const problem = discountProblem(discount, subtotalOf(readCart(s, yield* today).lines), yield* today)
				if (problem !== null || discount === undefined) return yield* new StoreRefused({ reason: problem ?? "That code isn’t valid." })
				yield* update((st) => ({ ...st, cart: { ...st.cart, promo: { code: discount.code, label: discountLabel(discount), kind: discount.kind, value: discount.value, problem: null } } }))
				return yield* cartNow
			})),
			removePromo: roundTrip(Effect.gen(function* () {
				yield* update((s) => ({ ...s, cart: { ...s.cart, promo: null } }))
				return yield* cartNow
			})),
			placeOrder: (input) => roundTrip(Effect.gen(function* () {
				const s = yield* get
				const cart = readCart(s, yield* today)
				if (cart.lines.length === 0) return yield* new StoreRefused({ reason: "Your bag is empty." })
				const short = cart.lines.find((l) => l.quantity > l.stock)
				if (short !== undefined) return yield* new StoreRefused({ reason: short.stock === 0 ? `${short.title} sold out while you were checking out. Remove it to continue.` : `Only ${short.stock} of ${short.title} left. Lower the quantity to continue.` })
				const subtotal = subtotalOf(cart.lines)
				const delivery = deliveryOptions(input.address.country, subtotal).find((d) => d.id === input.delivery)
				if (delivery === undefined) return yield* new StoreRefused({ reason: "Choose a delivery option." })
				const promo = cart.promo !== null && cart.promo.problem === null ? cart.promo : null
				const totals = totalsOf(cart.lines, promo, delivery, input.address.country)
				const at = yield* now
				const number = `#${1001 + s.orders.length}`
				const id = `o${1001 + s.orders.length}`
				const order: Order = {
					id, number, customer: shopper.id, email: input.email.trim(), placedAt: at,
					lines: cart.lines.map((l) => {
						const sku = variantOf(s, l.variant)?.variant.sku ?? ""
						return { variant: l.variant, product: l.product, handle: l.handle, title: l.title, kind: l.kind, size: l.size, color: l.color, sku, price: l.price, quantity: l.quantity, refunded: 0 }
					}),
					subtotal, discount: totals.discount, discountCode: promo?.code ?? null, shipping: totals.shipping ?? 0, tax: totals.tax ?? 0, total: totals.total, refunded: 0,
					address: input.address, delivery, payment: "authorized", fulfillment: "unfulfilled", tracking: null,
					events: [{ id: `${id}-placed`, at, kind: "placed", text: "Order placed on the online store", by: "Customer" }],
				}
				yield* update((st) => ({
					...st,
					orders: [order, ...st.orders],
					cart: { lines: [], promo: null },
					discounts: promo === null ? st.discounts : st.discounts.map((d) => (d.code === promo.code ? { ...d, used: d.used + 1 } : d)),
					products: st.products.map((p) => ({ ...p, variants: p.variants.map((v) => {
						const sold = cart.lines.find((l) => l.variant === v.id)
						return sold === undefined ? v : { ...v, stock: v.stock - sold.quantity }
					}) })),
				}))
				return order
			})),
			myOrders: read(Effect.map(get, (s) => s.orders.filter((o) => o.customer === shopper.id))),
			myOrder: (id) => read(Effect.flatMap(findOrder(id), (o) => (o.customer === shopper.id ? Effect.succeed(o) : Effect.fail(new StoreNotFound({ what: "order" }))))),
			addresses: read(Effect.map(get, (s) => s.addresses)),
			saveAddress: ({ id, label, address, isDefault }) => roundTrip(Effect.gen(function* () {
				const s = yield* get
				const saved: SavedAddress = { id: id ?? (yield* freshId("a")), label: label.trim() || "Address", address, isDefault: isDefault || s.addresses.length === 0 }
				const others = s.addresses.filter((a) => a.id !== saved.id).map((a) => (saved.isDefault ? { ...a, isDefault: false } : a))
				const exists = s.addresses.some((a) => a.id === saved.id)
				yield* update((st) => ({ ...st, addresses: exists ? st.addresses.map((a) => (a.id === saved.id ? saved : others.find((o) => o.id === a.id) ?? a)) : [...others, saved] }))
				return saved
			})),
			deleteAddress: (id) => roundTrip(update((s) => {
				const rest = s.addresses.filter((a) => a.id !== id)
				// the first left becomes the default when the default goes
				return { ...s, addresses: rest.some((a) => a.isDefault) ? rest : rest.map((a, i) => (i === 0 ? { ...a, isDefault: true } : a)) }
			})),
			returns: read(Effect.map(get, (s) => s.returns)),
			requestReturn: ({ order: orderId, lines, reason }) => roundTrip(Effect.gen(function* () {
				const order = yield* refuseMissing(findOrder(orderId))
				if (order.fulfillment !== "delivered") return yield* new StoreRefused({ reason: "Items can be returned once they’re delivered." })
				const chosen = lines.filter((l) => l.quantity > 0)
				if (chosen.length === 0) return yield* new StoreRefused({ reason: "Choose what you’re sending back." })
				const earlier = (yield* get).returns.filter((r) => r.order === order.id)
				for (const l of chosen) {
					const line = order.lines.find((x) => x.variant === l.variant)
					const left = line === undefined ? 0 : returnable(line, earlier)
					if (l.quantity > left) return yield* new StoreRefused({ reason: left === 0 ? `${line?.title ?? "That item"} is already on its way back.` : `Only ${left} of ${line!.title} can still go back.` })
				}
				// the sample emails the label at once; a real backend sets this when the carrier answers
				const request: ReturnRequest = {
					id: yield* freshId("rt"), order: order.id, number: order.number, createdAt: yield* now, reason, status: "label_sent",
					lines: chosen.map((l) => ({ variant: l.variant, quantity: l.quantity, title: order.lines.find((x) => x.variant === l.variant)?.title ?? "Item" })),
				}
				const note = yield* event("return", `Return requested: ${request.lines.map((l) => `${l.quantity} × ${l.title}`).join(", ")}`, "Customer")
				yield* update((s) => ({ ...s, returns: [request, ...s.returns], orders: s.orders.map((o) => (o.id === order.id ? { ...o, events: [note, ...o.events] } : o)) }))
				return request
			})),
			dashboard: read(Effect.gen(function* () {
				const s = yield* get
				// days are the merchant's calendar days, not UTC's: an order at 9 PM lands on today
				const days = salesByDay(s.orders, yield* today, zone).map((d, i) => ({ ...d, sessions: s.sessions[i] ?? 0 }))
				const units = new Map<string, { product: string; title: string; kind: Product["kind"]; color: string | null; units: number; sales: number }>()
				for (const o of s.orders) for (const l of o.lines) {
					const row = units.get(l.product) ?? { product: l.product, title: l.title, kind: l.kind, color: l.color, units: 0, sales: 0 }
					units.set(l.product, { ...row, units: row.units + l.quantity, sales: row.sales + l.price * l.quantity })
				}
				const lowStock = s.products.filter((p) => p.status === "active").flatMap((p) => p.variants.filter((v) => v.offered && v.stock <= 3)
					.map((v) => ({ product: p.id, title: [p.title, describe(v)].filter(Boolean).join(" · "), variant: v.id, stock: v.stock })))
				return {
					days,
					top: [...units.values()].sort((a, b) => b.sales - a.sales).slice(0, 5),
					toFulfill: s.orders.filter((o) => o.fulfillment === "unfulfilled").length,
					lowStock: lowStock.sort((a, b) => a.stock - b.stock).slice(0, 6),
				}
			})),
			products: read(Effect.map(get, (s) => s.products)),
			productById: (id) => read(Effect.flatMap(get, (s) => {
				const product = s.products.find((p) => p.id === id)
				return product === undefined ? Effect.fail(new StoreNotFound({ what: "product" })) : Effect.succeed(product)
			})),
			saveProduct: (id, draft) => roundTrip(Effect.gen(function* () {
				const s = yield* get
				const title = draft.title.trim()
				if (title === "") return yield* new StoreRefused({ reason: "Give the product a title." })
				const handle = draft.handle.trim().toLowerCase().replaceAll(/[^a-z0-9-]+/gu, "-").replaceAll(/^-+|-+$/gu, "")
				if (handle === "") return yield* new StoreRefused({ reason: "Give the product a URL handle." })
				if (s.products.some((p) => p.handle === handle && p.id !== id)) return yield* new StoreRefused({ reason: `Another product already uses /products/${handle}.` })
				const offered = draft.variants.filter((v) => v.offered)
				if (draft.status === "active" && offered.length === 0) return yield* new StoreRefused({ reason: "An active product needs at least one variant for sale." })
				const bad = offered.find((v) => v.price <= 0)
				if (bad !== undefined) return yield* new StoreRefused({ reason: `Set a price for ${describe(bad) || "the product"}.` })
				const existing = id === null ? undefined : s.products.find((p) => p.id === id)
				const productId = existing?.id ?? `p-${yield* freshId("new")}`
				const product: Product = {
					...(existing ?? { id: productId, rating: 0, reviews: 0, createdAt: yield* now, details: [] }),
					id: productId, handle, title, description: draft.description, status: draft.status, kind: draft.kind,
					sizes: draft.sizes, colors: draft.colors, media: draft.media, cost: draft.cost, tags: draft.tags, seo: draft.seo,
					variants: draft.variants.map((v, i) => ({ ...v, id: v.id === "" ? `${productId}-v${i + 1}` : v.id, stock: Math.max(0, Math.round(v.stock)) })),
				}
				yield* update((st) => ({ ...st, products: existing === undefined ? [product, ...st.products] : st.products.map((p) => (p.id === product.id ? product : p)) }))
				return product
			})),
			setProductStatus: (id, status) => roundTrip(Effect.gen(function* () {
				const s = yield* get
				if (!s.products.some((p) => p.id === id)) return yield* new StoreNotFound({ what: "product" })
				yield* update((st) => ({ ...st, products: st.products.map((p) => (p.id === id ? { ...p, status } : p)) }))
			})),
			orders: read(Effect.map(get, (s) => s.orders)),
			order: (id) => read(findOrder(id)),
			fulfill: (id, how) => roundTrip(Effect.gen(function* () {
				const order = yield* refuseMissing(findOrder(id))
				if (order.fulfillment !== "unfulfilled") return yield* new StoreRefused({ reason: `${order.number} is already ${order.fulfillment === "canceled" ? "canceled" : "fulfilled"}.` })
				if (how.number.trim() === "") return yield* new StoreRefused({ reason: "Enter the tracking number." })
				const items = order.lines.reduce((n, l) => n + l.quantity - l.refunded, 0)
				const e = yield* event("fulfilled", `Fulfilled ${formatCount(items, "item")} via ${how.carrier}${how.notify ? "; the customer was emailed" : ""}`, staff)
				const next: Order = { ...order, fulfillment: "fulfilled", payment: order.payment === "authorized" ? "paid" : order.payment, tracking: { carrier: how.carrier, number: how.number.trim() }, events: [e, ...order.events] }
				yield* saveOrder(next)
				return next
			})),
			advance: (id) => roundTrip(Effect.gen(function* () {
				const order = yield* refuseMissing(findOrder(id))
				const to = order.fulfillment === "fulfilled" ? "in_transit" : order.fulfillment === "in_transit" ? "delivered" : null
				if (to === null) return yield* new StoreRefused({ reason: order.fulfillment === "unfulfilled" ? "Fulfill the order first." : `${order.number} can’t move on from here.` })
				const e = yield* event(to, to === "in_transit" ? "Picked up by the carrier" : "Delivered", null)
				const next: Order = { ...order, fulfillment: to, events: [e, ...order.events] }
				yield* saveOrder(next)
				return next
			})),
			refund: (id, request) => roundTrip(Effect.gen(function* () {
				const order = yield* refuseMissing(findOrder(id))
				for (const line of request.lines) {
					const l = order.lines.find((x) => x.variant === line.variant)
					if (l === undefined) return yield* new StoreRefused({ reason: "That item isn’t on this order." })
					if (line.quantity < 0 || line.quantity > l.quantity - l.refunded) return yield* new StoreRefused({ reason: `Only ${l.quantity - l.refunded} of ${l.title} can still be refunded.` })
				}
				const shippingBack = request.shipping && !shippingRefunded(order) ? order.shipping : 0
				const amount = refundAmount(order, request.lines, request.shipping)
				const left = order.total - order.refunded
				if (amount <= 0) return yield* new StoreRefused({ reason: "Choose items or shipping to refund." })
				if (amount > left) return yield* new StoreRefused({ reason: `That’s more than the ${(left / 100).toFixed(2)} USD left to refund.` })
				const refunded = order.refunded + amount
				const reason = request.reason.trim()
				const e = yield* event("refunded", `Refunded ${(amount / 100).toFixed(2)} USD${shippingBack > 0 ? " including shipping" : ""}${reason === "" ? "" : `: ${reason}`}${request.restock ? "; items restocked" : ""}`, staff)
				const next: Order = {
					...order, refunded, payment: refunded >= order.total ? "refunded" : "partially_refunded",
					lines: order.lines.map((l) => ({ ...l, refunded: l.refunded + (request.lines.find((x) => x.variant === l.variant)?.quantity ?? 0) })),
					events: [e, ...order.events],
				}
				yield* update((s) => ({ ...(request.restock ? restockLines(s, request.lines) : s), orders: s.orders.map((o) => (o.id === next.id ? next : o)) }))
				return next
			})),
			cancel: (id, restock) => roundTrip(Effect.gen(function* () {
				const order = yield* refuseMissing(findOrder(id))
				if (order.fulfillment !== "unfulfilled") return yield* new StoreRefused({ reason: "Only an order that hasn’t shipped can be canceled. Refund it instead." })
				const e = yield* event("canceled", `Canceled; ${(order.total / 100).toFixed(2)} USD ${order.payment === "authorized" ? "released" : "refunded"}${restock ? ", items restocked" : ""}`, staff)
				const next: Order = { ...order, fulfillment: "canceled", payment: order.payment === "authorized" ? "voided" : "refunded", refunded: order.payment === "authorized" ? 0 : order.total, events: [e, ...order.events] }
				yield* update((s) => ({ ...(restock ? restockLines(s, order.lines) : s), orders: s.orders.map((o) => (o.id === next.id ? next : o)) }))
				return next
			})),
			addNote: (id, text) => roundTrip(Effect.gen(function* () {
				const order = yield* refuseMissing(findOrder(id))
				if (text.trim() === "") return yield* new StoreRefused({ reason: "Write a note first." })
				const e = yield* event("note", text.trim(), staff)
				const next: Order = { ...order, events: [e, ...order.events] }
				yield* saveOrder(next)
				return next
			})),
			customers: read(Effect.map(get, (s) => s.customers.map((c) => {
				const theirs = s.orders.filter((o) => o.customer === c.id && o.fulfillment !== "canceled")
				return { ...c, orders: theirs.length, spent: theirs.reduce((n, o) => n + o.total - o.refunded, 0), lastOrder: theirs[0]?.placedAt ?? null }
			}))),
			discounts: read(Effect.map(get, (s) => s.discounts)),
			createDiscount: (draft) => roundTrip(Effect.gen(function* () {
				const s = yield* get
				const code = draft.code.trim().toUpperCase()
				if (!/^[A-Z0-9_-]{3,24}$/u.test(code)) return yield* new StoreRefused({ reason: "Use 3 to 24 letters, numbers, dashes or underscores." })
				if (s.discounts.some((d) => d.code === code)) return yield* new StoreRefused({ reason: `${code} already exists.` })
				if (draft.kind === "percent" && (draft.value <= 0 || draft.value > 100)) return yield* new StoreRefused({ reason: "A percentage is between 1 and 100." })
				if (draft.kind === "fixed" && draft.value <= 0) return yield* new StoreRefused({ reason: "Enter an amount off." })
				const discount: Discount = { id: yield* freshId("d"), ...draft, code, startsAt: yield* today, used: 0, active: true }
				yield* update((st) => ({ ...st, discounts: [discount, ...st.discounts] }))
				return discount
			})),
			setDiscountActive: (id, active) => roundTrip(Effect.gen(function* () {
				const s = yield* get
				if (!s.discounts.some((d) => d.id === id)) return yield* new StoreNotFound({ what: "discount" })
				yield* update((st) => ({ ...st, discounts: st.discounts.map((d) => (d.id === id ? { ...d, active } : d)) }))
			})),
			deleteDiscount: (id) => roundTrip(update((s) => ({ ...s, discounts: s.discounts.filter((d) => d.id !== id) }))),
		})
	}))
}

/** The implementation the app runs. Swap in your backend's Layer here. */
export const StoreLive = Store.sample
