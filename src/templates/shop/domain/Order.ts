import { Query } from "effect/ui"
import { Schema } from "effect"
import { BasketLine, Delivery, Totals } from "./Basket.ts"

// An order, and the details checkout asks for. There is no payment here and no card field: take
// payment with your provider's own page or element, between the form and `placeOrder`.

export const countries = ["Australia", "Canada", "France", "Germany", "Ireland", "Japan", "United Kingdom", "United States"] as const

const filled = (message: string, most = 120) => Schema.Trim.check(Schema.isNonEmpty({ message }), Schema.isMaxLength(most))

/** The form's rules live in this Schema; the page adds none of its own. */
export const OrderDetails = /* @__PURE__ */ Schema.Struct({
	name: filled("Enter your name").annotate({ title: "Full name" }),
	email: filled("Enter your email", 254).check(Schema.isPattern(/^[^\s@]+@[^\s@]+\.[^\s@]+$/u, { message: "Enter an email like name@example.com" })).annotate({ title: "Email" }),
	line1: filled("Enter your street address").annotate({ title: "Street address" }),
	line2: Schema.optionalKey(Schema.String.check(Schema.isMaxLength(120))).annotate({ title: "Apartment or floor" }),
	city: filled("Enter your city or town").annotate({ title: "City or town" }),
	postcode: filled("Enter your postcode or ZIP code", 12).annotate({ title: "Postcode or ZIP code" }),
	country: Schema.Literals(countries).annotate({ title: "Country", message: "Choose a country" }),
	delivery: Delivery.annotate({ title: "Delivery" }),
})
export type OrderDetails = typeof OrderDetails.Type

export const Order = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	placed: Schema.String,
	lines: Schema.Array(BasketLine),
	details: OrderDetails,
	totals: Totals,
})
export type Order = typeof Order.Type

export const OrdersTag = Query.Tag("shop/Orders")

/** The order wasn't placed; `reason` is a sentence for the person. */
export class OrderRefused extends Schema.TaggedError<OrderRefused>()("OrderRefused", { reason: Schema.String }) {}

export class OrderNotFound extends Schema.TaggedError<OrderNotFound>()("OrderNotFound", { id: Schema.String }) {}
