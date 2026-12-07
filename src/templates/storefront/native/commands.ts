import { Command } from "effect/ui"
import { AccountTag, CartEdit, CartTag, CatalogTag, Cart, Order, OrdersTag, PlaceOrder, StoreRefused } from "../domain/Store.ts"
import { Store } from "../services/Store.ts"

// The writes the phone's screens make, over the same `Store` service as the browser's. Each answers
// with the service's own result; a screen maps it to its message with `Command.match`.

/** One change to the bag: add, set a quantity, remove, or put a removed line back. */
export class EditCart extends Command.Service<EditCart>()("storefront/native/EditCart", {
	args: { edit: CartEdit },
	success: Cart,
	error: StoreRefused,
	mode: "queue",
	invalidates: () => [CartTag],
}) {
	static readonly layer = this.toLayer(Store.useSync((store) => ({ edit }) => store.editCart(edit)))
}

/** The order, from the bag as it stands. */
export class PlaceOrderCommand extends Command.Service<PlaceOrderCommand>()("storefront/native/PlaceOrder", {
	args: { order: PlaceOrder },
	success: Order,
	error: StoreRefused,
	invalidates: () => [CartTag, OrdersTag, AccountTag, CatalogTag],
}) {
	static readonly layer = this.toLayer(Store.useSync((store) => ({ order }) => store.placeOrder(order)))
}
