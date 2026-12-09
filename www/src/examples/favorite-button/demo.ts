import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { FavoriteButton } from "../../../../src/FavoriteButton.ts"
import { sx } from "../../../../src/Sx.ts"
import { space } from "../../../../src/tokens.stylex.ts"

const styles = stylex.create({ row: { display: "flex", alignItems: "center", gap: space.md } })

const Message = UiSchema.TaggedEnum({ ClickedStar: {} })

export const FavoriteDemo = Html.component({
	name: "FavoriteDemo",
	model: Schema.Struct({ on: Schema.Boolean }),
	message: Message,
}).make({
	init: () => ({ on: true }),
	update: { ClickedStar: ($) => $.evolve({ on: (on) => !on }) },
	view: (h, { on }) =>
		h.div.attrs(sx(styles.row)).children(
			FavoriteButton(h, { on }).on("click", Message.ClickedStar()),
			FavoriteButton(h, { on, labelled: true }).on("click", Message.ClickedStar()),
		),
})

export const example = { title: "On a page's bar", description: "Icon-only by default; `labelled` adds Favorite or Favorited beside it." }
