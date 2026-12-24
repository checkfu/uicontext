import { Query } from "effect/ui"
import { Schema } from "effect"
import { Order, OrderNotFound, OrdersTag } from "../domain/Order.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Reads } from "../../shared/Reload.ts"
import { Shop } from "../services/Shop.ts"

/** A placed order. */
export class GetOrder extends Query.Service<GetOrder>()("shop/GetOrder", {
	args: { id: Schema.String },
	success: Order,
	error: Schema.Union([OrderNotFound, Unreachable]),
	staleTime: "5 minutes",
	tags: [Reads, OrdersTag],
}) {
	static readonly layer = this.toLayer(Shop.useSync((shop) => ({ id }) => shop.order(id)))
}
