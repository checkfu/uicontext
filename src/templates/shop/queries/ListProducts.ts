import { Query } from "effect/ui"
import { Option, Schema } from "effect"
import { CatalogPage, CatalogSearch } from "../domain/Catalog.ts"
import { ProductsTag } from "../domain/Product.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Reads } from "../../shared/Reload.ts"
import { Shop } from "../services/Shop.ts"

/** The products a search matches: the pages loaded so far. A new search starts from its first page. */
export class ListProducts extends Query.InfiniteService<ListProducts>()("shop/ListProducts", {
	args: CatalogSearch.fields,
	page: CatalogPage,
	items: (page) => page.products,
	key: (product) => product.id,
	cursor: Schema.String,
	next: (last) => Option.fromNullishOr(last.next),
	error: Unreachable,
	staleTime: "5 minutes",
	tags: [Reads, ProductsTag],
}) {
	static readonly layer = this.toLayer(Shop.useSync((shop) => (search, cursor) => shop.products(search, Option.getOrUndefined(cursor))))
}
