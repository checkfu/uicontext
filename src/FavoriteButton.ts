import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { iconPaths } from "./icons/paths.ts"
import { sx } from "./Sx.ts"
import { Toggle } from "./Toggle.ts"
import type { Size } from "./variants.ts"
import { color } from "./tokens.stylex.ts"
import { labels } from "./locale/labels.ts"
import { favoriteButtonLabels } from "./locale/en/favoriteButton.ts"

const { t } = labels(favoriteButtonLabels)

// The star that pins a page to the person's favorites. `aria-pressed` says whether it's on; the
// caller keeps the list (src/domain/Favorites.ts) and flips it on click. Icon-only by default, with
// the words in `title` and the accessible name; `labelled` adds "Favorite" or "Favorited" beside it.
//
//   FavoriteButton(h, { on: favorited }).on("click", Msg.ToggledFavorite())

const styles = stylex.create({
	star: { flexShrink: 0 },
	on: { color: color.warning },
})

export interface FavoriteButtonOptions {
	/** whether it's a favorite now */
	readonly on: boolean
	/** "Favorite" or "Favorited" beside the star */
	readonly labelled?: boolean | undefined
	readonly size?: Size | undefined
}

export const FavoriteButton = <M>(h: Html.H<M>, options: FavoriteButtonOptions) => {
	const name = t(h, options.on ? "favoriteButton.remove" : "favoriteButton.add")
	const star = h.svg
		.attrs({
			width: "15", height: "15", viewBox: "0 0 24 24", fill: options.on ? "currentColor" : "none", stroke: "currentColor", "stroke-width": "1.65",
			"stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true", ...sx(styles.star, options.on && styles.on),
		})
		.children(h.path.attr("d", iconPaths.star))
	return Toggle(h, { pressed: options.on, size: options.size ?? "sm", iconOnly: options.labelled !== true })
		// a labelled star is named by its words, and aria-pressed says whether it's on
		.attrs({ ...(options.labelled === true ? {} : { "aria-label": name }), title: name })
		.children(star, options.labelled === true && t(h, options.on ? "favoriteButton.favorited" : "favoriteButton.favorite"))
}
