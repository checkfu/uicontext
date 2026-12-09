import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { sx } from "../../../../src/Sx.ts"
import { Thumb, Thumbs } from "../../../../src/Thumbs.ts"
import { color, font, space } from "../../../../src/tokens.stylex.ts"

const styles = stylex.create({
	row: { display: "flex", alignItems: "center", gap: space.md, fontSize: font.sm, color: color.fg },
})

const Message = UiSchema.TaggedEnum({ Rated: { rating: Schema.NullOr(Thumb) } })

export const ThumbsDemo = Html.component({
	name: "ThumbsDemo",
	model: Schema.Struct({ rating: Schema.NullOr(Thumb) }),
	message: Message,
}).make({
	init: () => ({ rating: null }),
	update: { Rated: ($, { rating }) => $.evolve({ rating }) },
	view: (h, { rating }) =>
		h.div.attrs(sx(styles.row)).children(
			"Proposed: Customers can’t export the report",
			Thumbs(h, { rating, label: "Rate this proposal", onRate: (next) => Message.Rated({ rating: next }) }),
		),
})

export const example = { title: "On a proposal", description: "Press the lit thumb again to take it back." }
