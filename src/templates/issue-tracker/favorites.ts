import { Command, Component, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { type Favorite, type FavoriteChange, favoriteKey, favoriteStep, isFavorite } from "../../domain/Favorites.ts"
import { localeSource } from "../../locale/key.ts"
import { themeSource } from "../../theme/key.ts"
import { FavoriteKind } from "./domain/Favorites.ts"
import { ListFavorites } from "./queries/Favorites.ts"
import { ChangeFavorites } from "./writes.ts"

// The star on a page, for the browser and the phone: it reads the person's favorites and stars or
// unstars what the page shows. It turns at once and stays; if the change doesn't save it turns back. The
// hosts draw it: ./components/FavoriteStar.ts and ./native/FavoriteStar.ts.

export const FavoriteStarMessage = UiSchema.TaggedEnum({
	Toggled: {},
	/** the change didn't save: the star shows the list again */
	Refused: {},
})

const FavoriteStarDefinition = Component.define({
	name: "TrackerFavoriteStar",
	props: Schema.Struct({
		kind: FavoriteKind,
		target: Schema.String,
		/** what the sidebar calls it: "Checkout redesign", "WEB-40 Pay button stays disabled" */
		label: Schema.String,
	}),
	model: Schema.Struct({
		/** what the star shows until the list catches up */
		pending: Schema.NullOr(Schema.Boolean),
	}),
	message: FavoriteStarMessage,
	reads: { locale: localeSource, theme: themeSource },
	queries: { favorites: { query: ListFavorites, args: () => ({}) } },
})

/** Whether the star is on: what the person just pressed, else the list. */
export const starred = (pending: boolean | null, favorites: AsyncResult.AsyncResult<ReadonlyArray<Favorite>, unknown>, kind: string, target: string) =>
	pending ?? isFavorite(AsyncResult.getOrElse(favorites, () => []), kind, target)

export const FavoriteStarLogic = FavoriteStarDefinition.logic({
	init: () => ({ pending: null }),
	update: ($, message) => {
		switch (message._tag) {
			case "Toggled": {
				const { kind, target, label } = $.props
				const on = !starred($.model.pending, $.queries.favorites, kind, target)
				return $.evolve({ pending: on }).run(ChangeFavorites.make({ change: { _tag: "Set", kind, target, label, on } }).pipe(Command.match({
					onSuccess: () => Component.noop,
					onFailure: () => FavoriteStarMessage.Refused(),
				})))
			}
			case "Refused": return $.evolve({ pending: null })
		}
	},
})

/** The change for a Favorites page's Up, Down or Remove on one row. */
export const favoritesChange = (list: ReadonlyArray<Favorite>, favorite: Favorite, action: "up" | "down" | "remove"): FavoriteChange | null =>
	action === "remove" ? { _tag: "Set", kind: favorite.kind, target: favorite.target, label: favorite.label, on: false } : favoriteStep(list, favorite, action === "up" ? -1 : 1)

/** A sidebar link's id for a favorite. */
export const favoriteLinkId = (favorite: Favorite) => `favorite:${favoriteKey(favorite)}`

/** The change a drag in the sidebar's Favorites asks for: `item` before `before` (a link's id; anything else is the end). */
export const favoriteMove = (list: ReadonlyArray<Favorite>, move: { readonly section: string; readonly item: string; readonly before: string | null }): FavoriteChange | null => {
	if (move.section !== "favorites") return null
	const moving = list.find((f) => favoriteLinkId(f) === move.item)
	if (moving === undefined) return null
	const before = list.find((f) => favoriteLinkId(f) === move.before)
	return { _tag: "Move", kind: moving.kind, target: moving.target, before: before === undefined ? null : favoriteKey(before) }
}
