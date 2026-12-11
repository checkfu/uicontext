import type * as Native from "@effect/ui-native/Native"
import { iconPaths } from "../icons/paths.ts"
import type { Size } from "../variants.ts"
import { Button } from "./Button.ts"
import { PathIcon } from "./Icon.ts"
import { themeOf } from "./Theme.ts"
import { labels } from "../locale/labels.ts"
import { favoriteButtonLabels } from "../locale/en/favoriteButton.ts"

const { t: say } = labels(favoriteButtonLabels)

// The star that pins a screen to the person's favorites, on a phone: filled while it's on. The
// caller keeps the list (src/domain/Favorites.ts) and flips it on press.
//
//   FavoriteButton(h, { on: favorited, onPress: Msg.PressedFavorite() })

export interface FavoriteButtonOptions<M> {
	/** whether it's a favorite now */
	readonly on: boolean
	readonly onPress: M
	readonly size?: Size | undefined
	readonly testID?: string | undefined
}

export const FavoriteButton = <M>(h: Native.H<M>, options: FavoriteButtonOptions<M>) => {
	const t = themeOf(h)
	return Button(h, {
		label: say(h, options.on ? "favoriteButton.remove" : "favoriteButton.add"),
		iconOnly: true,
		emphasis: "ghost",
		size: options.size ?? "sm",
		onPress: options.onPress,
		icon: PathIcon(h, iconPaths.star, { size: 18, ...(options.on ? { fill: t.color.warning } : { color: t.color.muted }) }),
		...(options.testID === undefined ? {} : { testID: options.testID }),
	}, { selected: options.on })
}
