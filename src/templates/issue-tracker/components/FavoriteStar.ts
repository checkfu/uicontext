import { Html } from "effect/ui/html"
import { Component } from "effect/ui"
import { FavoriteButton } from "../../../FavoriteButton.ts"
import { FavoriteStarLogic, FavoriteStarMessage, starred } from "../favorites.ts"
import { ListFavorites } from "../queries/Favorites.ts"
import { IssuesLive } from "../services/Issues.ts"
import { ChangeFavorites } from "../writes.ts"
import { Layer } from "effect"

/** The star in a page's bar, in the browser; what it does is in ../favorites.ts. */
const FavoriteStarNoDeps = Html.component(FavoriteStarLogic).make({
	view: (h, model) => FavoriteButton(h, { on: starred(model.pending, h.queries.favorites, h.props.kind, h.props.target) })
		.on("click", FavoriteStarMessage.Toggled()),
})

export const FavoriteStar = FavoriteStarNoDeps.pipe(Component.provide(Layer.mergeAll(ListFavorites.layer, ChangeFavorites.layer).pipe(Layer.provide(IssuesLive))))
