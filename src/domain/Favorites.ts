import { Schema } from "effect"

// Favorites: the things a person pins to the top of their own sidebar with a star, in the order they
// chose. Each is a kind (an issue, a project, a view), the one it points at, and the name it shows.
// Only its owner sees the list. The rules are here; an app keeps the list and runs `changeFavorites`.

export const Favorite = /* @__PURE__ */ Schema.Struct({
	kind: Schema.String,
	target: Schema.String,
	/** the name it shows, as it read when it was starred */
	label: Schema.String,
})
export type Favorite = typeof Favorite.Type

export const FavoriteChange = /* @__PURE__ */ Schema.Union([
	/** stars it (at the end) or takes the star off */
	Schema.TaggedStruct("Set", { kind: Schema.String, target: Schema.String, label: Schema.String, on: Schema.Boolean }),
	/** puts it before another, or last when `before` is null */
	Schema.TaggedStruct("Move", { kind: Schema.String, target: Schema.String, before: Schema.NullOr(Schema.String) }),
])
export type FavoriteChange = typeof FavoriteChange.Type

/** One favorite's key: its kind and what it points at. */
export const favoriteKey = (favorite: { readonly kind: string; readonly target: string }) => `${favorite.kind}:${favorite.target}`

export const isFavorite = (list: ReadonlyArray<Favorite>, kind: string, target: string) =>
	list.some((f) => f.kind === kind && f.target === target)

/** The longest name a favorite keeps; the sidebar ends a long one in "…" anyway. */
export const FAVORITE_LABEL_MAX = 120

/** The list after a change. Starring twice keeps the first place; a move to itself changes nothing. */
export const changeFavorites = (list: ReadonlyArray<Favorite>, change: FavoriteChange): ReadonlyArray<Favorite> => {
	const key = favoriteKey(change)
	const rest = list.filter((f) => favoriteKey(f) !== key)
	switch (change._tag) {
		case "Set": {
			if (!change.on) return rest
			if (rest.length < list.length) return list
			const label = (change.label.trim() || change.target).slice(0, FAVORITE_LABEL_MAX)
			return [...list, { kind: change.kind, target: change.target, label }]
		}
		case "Move": {
			const moving = list.find((f) => favoriteKey(f) === key)
			if (moving === undefined || change.before === key) return list
			const at = change.before === null ? -1 : rest.findIndex((f) => favoriteKey(f) === change.before)
			return at === -1 ? [...rest, moving] : [...rest.slice(0, at), moving, ...rest.slice(at)]
		}
	}
}

/** The change that moves one up (-1) or down (+1) a place, or null at the end of the list. */
export const favoriteStep = (list: ReadonlyArray<Favorite>, favorite: Favorite, by: -1 | 1): FavoriteChange | null => {
	const at = list.findIndex((f) => favoriteKey(f) === favoriteKey(favorite))
	if (at === -1) return null
	if (by === -1) {
		const above = list[at - 1]
		return above === undefined ? null : { _tag: "Move", kind: favorite.kind, target: favorite.target, before: favoriteKey(above) }
	}
	if (list[at + 1] === undefined) return null
	const after = list[at + 2]
	return { _tag: "Move", kind: favorite.kind, target: favorite.target, before: after === undefined ? null : favoriteKey(after) }
}
