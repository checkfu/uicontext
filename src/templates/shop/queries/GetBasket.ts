import { Query } from "effect/ui"
import { Basket, BasketTag } from "../domain/Basket.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Reads } from "../../shared/Reload.ts"
import { Shop } from "../services/Shop.ts"

/** The basket. Every page reads this one entry, so an edit shows in the header and on the page at once. */
export class GetBasket extends Query.Service<GetBasket>()("shop/GetBasket", {
	success: Basket,
	error: Unreachable,
	staleTime: "30 seconds",
	tags: [Reads, BasketTag],
}) {
	static readonly layer = this.toLayer(Shop.useSync((shop) => () => shop.basket))
}
