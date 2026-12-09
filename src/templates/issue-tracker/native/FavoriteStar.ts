import * as Native from "@effect/ui-native/Native"
import { Component } from "effect/ui"
import { Layer } from "effect"
import { FavoriteButton } from "../../../native/FavoriteButton.ts"
import { FavoriteStarLogic, FavoriteStarMessage, starred } from "../favorites.ts"
import { ListFavorites } from "../queries/Favorites.ts"
import { IssuesLive } from "../services/Issues.ts"
import { ChangeFavorites } from "../writes.ts"

/** The star on a screen, on a phone; what it does is in ../favorites.ts. */
const FavoriteStarNoDeps = Native.component(FavoriteStarLogic).make({
	view: (h, model) => FavoriteButton(h, {
		on: starred(model.pending, h.queries.favorites, h.props.kind, h.props.target),
		onPress: FavoriteStarMessage.Toggled(),
		testID: `favorite-${h.props.kind}-${h.props.target}`,
	}),
})

export const FavoriteStar = FavoriteStarNoDeps.pipe(Component.provide(Layer.mergeAll(ListFavorites.layer, ChangeFavorites.layer).pipe(Layer.provide(IssuesLive))))
