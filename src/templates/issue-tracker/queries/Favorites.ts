import { Query } from "effect/ui"
import { Schema } from "effect"
import { Favorite } from "../../../domain/Favorites.ts"
import { FavoritesTag } from "../domain/Favorites.ts"
import { Issues } from "../services/Issues.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Reads } from "../../shared/Reload.ts"

/** What the signed-in person starred, in their order: the sidebar's Favorites and each page's star. */
export class ListFavorites extends Query.Service<ListFavorites>()("issue-tracker/ListFavorites", {
	success: Schema.Array(Favorite),
	error: Unreachable,
	staleTime: "30 seconds",
	tags: [Reads, FavoritesTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => () => issues.favorites))
}
