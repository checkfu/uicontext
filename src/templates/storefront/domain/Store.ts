import { Query } from "effect/ui"
import { Schema } from "effect"

// The shop's nouns. Money is whole cents everywhere, so totals never drift by a fraction. A product
// has up to two options (size and color) and one variant per pair it's sold in; stock lives on the
// variant, so one color can sell out while the rest stay. The cart, the checkout and the admin all
// read the same catalog through the `Store` service.

/** Whole cents: 4800 is $48.00. */
export const Cents = /* @__PURE__ */ Schema.Int.annotate({ description: "An amount in whole cents: 4800 is $48.00." })
export type Cents = typeof Cents.Type

/** What a product's generated picture draws. Your catalog has photos; the sample draws these. */
export const Kind = /* @__PURE__ */ Schema.Literals(["tee", "sweater", "beanie", "cap", "tote", "backpack", "mug", "bottle", "candle", "vase"])
export type Kind = typeof Kind.Type

export const ProductStatus = /* @__PURE__ */ Schema.Literals(["active", "draft", "archived"])
export type ProductStatus = typeof ProductStatus.Type

export const Variant = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	sku: Schema.String,
	/** null for a product with no sizes */
	size: Schema.NullOr(Schema.String),
	/** null for a product with one look */
	color: Schema.NullOr(Schema.String),
	price: Cents,
	/** the price before a sale; shown struck through when it's higher than `price` */
	compareAt: Schema.NullOr(Cents),
	stock: Schema.Int,
	/** false: not sold in this pair at all (a size that isn't made in that color) */
	offered: Schema.Boolean,
})
export type Variant = typeof Variant.Type

/** A picture the merchant uploaded. Without any, the shop draws the product's art. */
export const Media = /* @__PURE__ */ Schema.Struct({ id: Schema.String, url: Schema.String, alt: Schema.String })
export type Media = typeof Media.Type

export const Product = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	/** the product's address: /products/:handle */
	handle: Schema.String,
	title: Schema.String,
	kind: Kind,
	description: Schema.String,
	details: Schema.Array(Schema.String),
	status: ProductStatus,
	/** sizes in the order they're picked, smallest first; empty when it comes in one size */
	sizes: Schema.Array(Schema.String),
	colors: Schema.Array(Schema.String),
	variants: Schema.Array(Variant),
	media: Schema.Array(Media),
	/** the average of its reviews, 0 with none */
	rating: Schema.Number,
	reviews: Schema.Int,
	/** an ISO date: newest first in "New arrivals" */
	createdAt: Schema.String,
	tags: Schema.Array(Schema.String),
	/** what the cost of one is, for the margin the editor shows */
	cost: Schema.NullOr(Cents),
	seo: Schema.Struct({ title: Schema.String, description: Schema.String }),
})
export type Product = typeof Product.Type

export const Collection = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	title: Schema.String,
	blurb: Schema.String,
	/** the kinds it shows; empty for every kind */
	kinds: Schema.Array(Kind),
	/** what its tile draws */
	cover: Schema.Struct({ kind: Kind, color: Schema.String }),
})
export type Collection = typeof Collection.Type

export const Review = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	product: Schema.String,
	author: Schema.String,
	rating: Schema.Int,
	title: Schema.String,
	body: Schema.String,
	date: Schema.String,
	/** they bought it here */
	verified: Schema.Boolean,
	/** the size they bought, for clothes */
	size: Schema.NullOr(Schema.String),
})
export type Review = typeof Review.Type

export const ProductDetail = /* @__PURE__ */ Schema.Struct({
	product: Product,
	reviews: Schema.Array(Review),
	/** how many reviews gave 5, 4, 3, 2 and 1 stars */
	histogram: Schema.Array(Schema.Int),
	related: Schema.Array(Product),
})
export type ProductDetail = typeof ProductDetail.Type

// ——— the cart ———

export const CartLine = /* @__PURE__ */ Schema.Struct({
	variant: Schema.String,
	product: Schema.String,
	handle: Schema.String,
	title: Schema.String,
	kind: Kind,
	size: Schema.NullOr(Schema.String),
	color: Schema.NullOr(Schema.String),
	price: Cents,
	compareAt: Schema.NullOr(Cents),
	quantity: Schema.Int,
	/** what's left to sell; a line can't ask for more */
	stock: Schema.Int,
})
export type CartLine = typeof CartLine.Type

export const DiscountKind = /* @__PURE__ */ Schema.Literals(["percent", "fixed", "shipping"])
export type DiscountKind = typeof DiscountKind.Type

/** A code on the cart, as the shop read it: what it takes off, and why it no longer applies, if it doesn't. */
export const Promo = /* @__PURE__ */ Schema.Struct({
	code: Schema.String,
	label: Schema.String,
	kind: DiscountKind,
	value: Schema.Number,
	/** the cart changed since: "That code needs a subtotal of $120 or more." */
	problem: Schema.NullOr(Schema.String),
})
export type Promo = typeof Promo.Type

export const Cart = /* @__PURE__ */ Schema.Struct({
	lines: Schema.Array(CartLine),
	/** the promo code applied, as the shop read it */
	promo: Schema.NullOr(Promo),
})
export type Cart = typeof Cart.Type

/** One change to the cart, as the shopper asked for it. The service answers with the cart. */
export const CartEdit = /* @__PURE__ */ Schema.Union([
	Schema.TaggedStruct("Add", { variant: Schema.String, quantity: Schema.Int }),
	Schema.TaggedStruct("Set", { variant: Schema.String, quantity: Schema.Int }),
	Schema.TaggedStruct("Remove", { variant: Schema.String }),
	/** Undo of a Remove: the line back where it was */
	Schema.TaggedStruct("Restore", { variant: Schema.String, quantity: Schema.Int, index: Schema.Int }),
])
export type CartEdit = typeof CartEdit.Type

// ——— addresses, delivery and orders ———

export const Address = /* @__PURE__ */ Schema.Struct({
	name: Schema.String,
	line1: Schema.String,
	line2: Schema.String,
	city: Schema.String,
	/** a state, province, prefecture or county; "" where the country has none */
	region: Schema.String,
	postal: Schema.String,
	/** ISO 3166 alpha-2 */
	country: Schema.String,
	phone: Schema.String,
})
export type Address = typeof Address.Type

export const SavedAddress = /* @__PURE__ */ Schema.Struct({ id: Schema.String, label: Schema.String, address: Address, isDefault: Schema.Boolean })
export type SavedAddress = typeof SavedAddress.Type

export const DeliveryOption = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	label: Schema.String,
	price: Cents,
	/** business days from the order to the door */
	days: Schema.Tuple([Schema.Int, Schema.Int]),
})
export type DeliveryOption = typeof DeliveryOption.Type

export const Fulfillment = /* @__PURE__ */ Schema.Literals(["unfulfilled", "fulfilled", "in_transit", "delivered", "canceled"])
export type Fulfillment = typeof Fulfillment.Type

export const Payment = /* @__PURE__ */ Schema.Literals(["authorized", "paid", "partially_refunded", "refunded", "voided"])
export type Payment = typeof Payment.Type

export const OrderLine = /* @__PURE__ */ Schema.Struct({
	variant: Schema.String,
	product: Schema.String,
	handle: Schema.String,
	title: Schema.String,
	kind: Kind,
	size: Schema.NullOr(Schema.String),
	color: Schema.NullOr(Schema.String),
	sku: Schema.String,
	price: Cents,
	quantity: Schema.Int,
	/** units refunded so far */
	refunded: Schema.Int,
})
export type OrderLine = typeof OrderLine.Type

export const OrderEventKind = /* @__PURE__ */ Schema.Literals(["placed", "paid", "fulfilled", "in_transit", "delivered", "refunded", "canceled", "note", "return"])

export const OrderEvent = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	at: Schema.String,
	kind: OrderEventKind,
	text: Schema.String,
	/** who did it: a teammate, or "Customer" */
	by: Schema.NullOr(Schema.String),
})
export type OrderEvent = typeof OrderEvent.Type

export const Order = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	/** what people say: "#1042" */
	number: Schema.String,
	customer: Schema.String,
	email: Schema.String,
	placedAt: Schema.String,
	lines: Schema.Array(OrderLine),
	subtotal: Cents,
	discount: Cents,
	discountCode: Schema.NullOr(Schema.String),
	shipping: Cents,
	tax: Cents,
	total: Cents,
	/** refunded so far */
	refunded: Cents,
	address: Address,
	delivery: DeliveryOption,
	payment: Payment,
	fulfillment: Fulfillment,
	tracking: Schema.NullOr(Schema.Struct({ carrier: Schema.String, number: Schema.String })),
	events: Schema.Array(OrderEvent),
})
export type Order = typeof Order.Type

export const ReturnReason = /* @__PURE__ */ Schema.Literals(["too_small", "too_large", "not_as_pictured", "damaged", "changed_mind"])
export type ReturnReason = typeof ReturnReason.Type
export const returnReasons: ReadonlyArray<{ readonly value: ReturnReason; readonly label: string }> = [
	{ value: "too_small", label: "Too small" },
	{ value: "too_large", label: "Too large" },
	{ value: "not_as_pictured", label: "Not as pictured" },
	{ value: "damaged", label: "Arrived damaged" },
	{ value: "changed_mind", label: "Changed my mind" },
]

export const ReturnRequest = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	order: Schema.String,
	number: Schema.String,
	createdAt: Schema.String,
	lines: Schema.Array(Schema.Struct({ variant: Schema.String, title: Schema.String, quantity: Schema.Int })),
	reason: ReturnReason,
	status: Schema.Literals(["requested", "label_sent", "received", "refunded"]),
})
export type ReturnRequest = typeof ReturnRequest.Type

export const Customer = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	name: Schema.String,
	email: Schema.String,
	city: Schema.String,
	country: Schema.String,
	joined: Schema.String,
	orders: Schema.Int,
	spent: Cents,
	lastOrder: Schema.NullOr(Schema.String),
	marketing: Schema.Boolean,
})
export type Customer = typeof Customer.Type

export const Discount = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	code: Schema.String,
	kind: DiscountKind,
	/** a percent (15 is 15% off), cents off, or 0 for free shipping */
	value: Schema.Number,
	minSubtotal: Cents,
	startsAt: Schema.String,
	endsAt: Schema.NullOr(Schema.String),
	usageLimit: Schema.NullOr(Schema.Int),
	used: Schema.Int,
	active: Schema.Boolean,
})
export type Discount = typeof Discount.Type

export const NewDiscount = /* @__PURE__ */ Schema.Struct({
	code: Schema.String,
	kind: DiscountKind,
	value: Schema.Number,
	minSubtotal: Cents,
	endsAt: Schema.NullOr(Schema.String),
	usageLimit: Schema.NullOr(Schema.Int),
})
export type NewDiscount = typeof NewDiscount.Type

/** What the shopper gave at checkout. The card goes to the payment provider, never here. */
export const PlaceOrder = /* @__PURE__ */ Schema.Struct({
	email: Schema.String,
	address: Address,
	delivery: Schema.String,
	marketing: Schema.Boolean,
})
export type PlaceOrder = typeof PlaceOrder.Type

/** A refund: units per variant, shipping or not, and whether the units go back on the shelf. */
export const RefundRequest = /* @__PURE__ */ Schema.Struct({
	lines: Schema.Array(Schema.Struct({ variant: Schema.String, quantity: Schema.Int })),
	shipping: Schema.Boolean,
	restock: Schema.Boolean,
	reason: Schema.String,
})
export type RefundRequest = typeof RefundRequest.Type

export const ProductDraft = /* @__PURE__ */ Schema.Struct({
	title: Schema.String,
	handle: Schema.String,
	description: Schema.String,
	status: ProductStatus,
	kind: Kind,
	sizes: Schema.Array(Schema.String),
	colors: Schema.Array(Schema.String),
	variants: Schema.Array(Variant),
	media: Schema.Array(Media),
	cost: Schema.NullOr(Cents),
	tags: Schema.Array(Schema.String),
	seo: Schema.Struct({ title: Schema.String, description: Schema.String }),
})
export type ProductDraft = typeof ProductDraft.Type

export const Dashboard = /* @__PURE__ */ Schema.Struct({
	/** one row a day, oldest first */
	days: Schema.Array(Schema.Struct({ date: Schema.String, sales: Cents, orders: Schema.Int, sessions: Schema.Int })),
	top: Schema.Array(Schema.Struct({ product: Schema.String, title: Schema.String, kind: Kind, color: Schema.NullOr(Schema.String), units: Schema.Int, sales: Cents })),
	toFulfill: Schema.Int,
	lowStock: Schema.Array(Schema.Struct({ product: Schema.String, title: Schema.String, variant: Schema.String, stock: Schema.Int })),
})
export type Dashboard = typeof Dashboard.Type

export class StoreNotFound extends Schema.TaggedError<StoreNotFound>()("StoreNotFound", { what: Schema.String }) {}
/** The shop said no, and why, in words the person can act on. */
export class StoreRefused extends Schema.TaggedError<StoreRefused>()("StoreRefused", { reason: Schema.String }) {}

export const CatalogTag = Query.Tag("store/catalog")
export const CartTag = Query.Tag("store/cart")
export const OrdersTag = Query.Tag("store/orders")
export const AccountTag = Query.Tag("store/account")
export const DiscountsTag = Query.Tag("store/discounts")
