import { UiSchema } from "effect/ui"
import type { Html } from "effect/ui/html"
import { type Favorite, isFavorite } from "../../../../src/domain/Favorites.ts"
import { FavoriteButton } from "../../../../src/FavoriteButton.ts"

const Message = UiSchema.TaggedEnum({ ClickedStar: {} })

// the list lives in your Model; ClickedStar runs `changeFavorites` with a Set change
export const ProjectStar = (h: Html.H<typeof Message.Type>, favorites: ReadonlyArray<Favorite>, project: string) =>
	FavoriteButton(h, { on: isFavorite(favorites, "project", project) }).on("click", Message.ClickedStar())
