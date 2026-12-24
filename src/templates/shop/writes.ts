import { Command } from "effect/ui"
import { Schema } from "effect"
import { addLine, BasketLine, BasketRefused, BasketTag, removeLine, setQuantity } from "./domain/Basket.ts"
import { OrderDetails, OrderRefused, OrdersTag } from "./domain/Order.ts"
import { ProductsTag } from "./domain/Product.ts"
import { GetBasket } from "./queries/GetBasket.ts"
import { GetProduct } from "./queries/GetProduct.ts"
import { Shop } from "./services/Shop.ts"
import { Unreachable } from "../shared/sample.ts"

// The shop's writes. An edit to the basket declares an `optimistic` patch: the basket shows it as the
// Command is issued and keeps it until the service's own answer is back. If the service refuses, the
// patch is dropped, so the basket is as it was, and the root says why. Nothing here undoes anything
// by hand. The edits queue, so three quick presses reach the service in order.

const Refusal = Schema.Union([BasketRefused, Unreachable])

/** Adds to the basket. The patch needs a whole line to draw; the service takes the variant and the quantity and looks up its own price. */
export class AddToBasket extends Command.Service<AddToBasket>()("shop/AddToBasket", {
	args: { line: BasketLine },
	error: Refusal,
	mode: "queue",
	// a refusal means the page's stock was out of date, so the product is read again too
	invalidates: ({ line }) => [BasketTag, GetProduct.entry({ id: line.product })],
	optimistic: ({ line }) => [GetBasket.patch({}, (basket) => addLine(basket, line))],
}) {
	static readonly layer = this.toLayer(Shop.useSync((shop) => ({ line }) => shop.add(line.variant, line.quantity)))
}

/** Sets how many of a line there are. */
export class SetQuantity extends Command.Service<SetQuantity>()("shop/SetQuantity", {
	args: { variant: Schema.String, quantity: Schema.Int },
	error: Refusal,
	mode: "queue",
	invalidates: () => [BasketTag],
	optimistic: ({ variant, quantity }) => [GetBasket.patch({}, (basket) => setQuantity(basket, variant, quantity))],
}) {
	static readonly layer = this.toLayer(Shop.useSync((shop) => ({ variant, quantity }) => shop.setQuantity(variant, quantity)))
}

/** Takes a line out. */
export class RemoveFromBasket extends Command.Service<RemoveFromBasket>()("shop/RemoveFromBasket", {
	args: { variant: Schema.String },
	error: Refusal,
	mode: "queue",
	invalidates: () => [BasketTag],
	optimistic: ({ variant }) => [GetBasket.patch({}, (basket) => removeLine(basket, variant))],
}) {
	static readonly layer = this.toLayer(Shop.useSync((shop) => ({ variant }) => shop.remove(variant)))
}

/** Places the order for what's in the basket, and answers with its number. It isn't optimistic: an order counts once the shop says so. */
export class PlaceOrder extends Command.Service<PlaceOrder>()("shop/PlaceOrder", {
	args: { details: OrderDetails },
	success: Schema.String,
	error: Schema.Union([OrderRefused, Unreachable]),
	mode: "queue",
	invalidates: () => [BasketTag, OrdersTag, ProductsTag],
}) {
	static readonly layer = this.toLayer(Shop.useSync((shop) => ({ details }) => shop.placeOrder(details)))
}
