import { Command } from "effect/ui"
import { Schema } from "effect"
import { AccountTag, Address, CartEdit, CartTag, CatalogTag, Cart, Order, OrdersTag, PlaceOrder, ReturnReason, ReturnRequest, SavedAddress, StoreRefused } from "../domain/Store.ts"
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

/** Adds an address, or saves one already there; the default moves to it when asked. */
export class SaveAddress extends Command.Service<SaveAddress>()("storefront/native/SaveAddress", {
	args: { id: Schema.NullOr(Schema.String), label: Schema.String, address: Address, isDefault: Schema.Boolean },
	success: SavedAddress,
	error: StoreRefused,
	invalidates: () => [AccountTag],
}) {
	static readonly layer = this.toLayer(Store.useSync((store) => (address) => store.saveAddress(address)))
}

/** Forgets an address; the first left becomes the default when the default goes. */
export class DeleteAddress extends Command.Service<DeleteAddress>()("storefront/native/DeleteAddress", {
	args: { id: Schema.String },
	invalidates: () => [AccountTag],
}) {
	static readonly layer = this.toLayer(Store.useSync((store) => ({ id }) => store.deleteAddress(id)))
}

/** Sends units of a delivered order's lines back, for one reason. */
export class RequestReturn extends Command.Service<RequestReturn>()("storefront/native/RequestReturn", {
	args: { order: Schema.String, lines: Schema.Array(Schema.Struct({ variant: Schema.String, quantity: Schema.Number })), reason: ReturnReason },
	success: ReturnRequest,
	error: StoreRefused,
	invalidates: () => [AccountTag, OrdersTag],
}) {
	static readonly layer = this.toLayer(Store.useSync((store) => (request) => store.requestReturn(request)))
}
