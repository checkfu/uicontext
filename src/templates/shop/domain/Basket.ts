import { Query } from "effect/ui"
import { Schema } from "effect"
import { Art, Color } from "./Product.ts"

// The basket, and the edits to it as pure functions. The service runs them on what it stores, and each
// Command's optimistic patch runs the same ones on what the page shows, so the two agree.

export const BasketLine = /* @__PURE__ */ Schema.Struct({
	/** the variant's id: a color in a size has one line */
	variant: Schema.String,
	product: Schema.String,
	name: Schema.String,
	art: Art,
	color: Color,
	size: Schema.NullOr(Schema.String),
	/** the price of one, in the currency's smallest unit */
	price: Schema.Int,
	quantity: Schema.Int,
	/** how many the shop has; the basket doesn't hold any back, so it can fall under `quantity` */
	left: Schema.Int,
})
export type BasketLine = typeof BasketLine.Type

export const Basket = /* @__PURE__ */ Schema.Struct({ lines: Schema.Array(BasketLine) })
export type Basket = typeof Basket.Type

/** The most of one variant a basket takes. */
export const MOST = 20

/** Adds a line, or its quantity to the line already there. */
export const addLine = (basket: Basket, line: BasketLine): Basket => ({
	lines: basket.lines.some((l) => l.variant === line.variant)
		? basket.lines.map((l) => (l.variant === line.variant ? { ...l, quantity: l.quantity + line.quantity } : l))
		: [...basket.lines, line],
})

export const setQuantity = (basket: Basket, variant: string, quantity: number): Basket => ({
	lines: basket.lines.map((l) => (l.variant === variant ? { ...l, quantity } : l)),
})

export const removeLine = (basket: Basket, variant: string): Basket => ({ lines: basket.lines.filter((l) => l.variant !== variant) })

/** How many things are in it. */
export const countOf = (basket: Basket): number => basket.lines.reduce((sum, l) => sum + l.quantity, 0)

/** How many of one variant are in it. */
export const quantityOf = (basket: Basket, variant: string): number => basket.lines.find((l) => l.variant === variant)?.quantity ?? 0

/** "Slate, Large": what tells two lines of one product apart. */
export const optionsOf = (line: Pick<BasketLine, "color" | "size">): string => (line.size === null ? line.color.name : `${line.color.name}, ${line.size}`)

export const Delivery = /* @__PURE__ */ Schema.Literals(["standard", "express"])
export type Delivery = typeof Delivery.Type

export const deliveryLabel: Readonly<Record<Delivery, string>> = { standard: "Standard, 3 to 5 working days", express: "Express, next working day" }

/** Standard delivery is free from this much. */
export const FREE_FROM = 7500

export const Totals = /* @__PURE__ */ Schema.Struct({ subtotal: Schema.Int, delivery: Schema.Int, total: Schema.Int })
export type Totals = typeof Totals.Type

export const deliveryCost = (subtotal: number, delivery: Delivery): number => (delivery === "express" ? 1200 : subtotal >= FREE_FROM ? 0 : 500)

/** What the lines come to. The page shows these sums and the service charges them. */
export const totalsOf = (lines: ReadonlyArray<Pick<BasketLine, "price" | "quantity">>, delivery: Delivery): Totals => {
	const subtotal = lines.reduce((sum, l) => sum + l.price * l.quantity, 0)
	const cost = deliveryCost(subtotal, delivery)
	return { subtotal, delivery: cost, total: subtotal + cost }
}

export const BasketTag = Query.Tag("shop/Basket")

/** The service wouldn't make the change; `reason` is a sentence for the person. */
export class BasketRefused extends Schema.TaggedError<BasketRefused>()("BasketRefused", { reason: Schema.String }) {}
