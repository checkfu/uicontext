import { Query } from "effect/ui"
import { Schema } from "effect"
import { Product, ProductNotFound, ProductsTag } from "../domain/Product.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Reads } from "../../shared/Reload.ts"
import { Shop } from "../services/Shop.ts"

/** One product, with what's left of each color and size. */
export class GetProduct extends Query.Service<GetProduct>()("shop/GetProduct", {
	args: { id: Schema.String },
	success: Product,
	error: Schema.Union([ProductNotFound, Unreachable]),
	staleTime: "30 seconds",
	tags: [Reads, ProductsTag],
}) {
	static readonly layer = this.toLayer(Shop.useSync((shop) => ({ id }) => shop.product(id)))
}
