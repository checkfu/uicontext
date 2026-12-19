import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Reaction, Reactions, toggleReaction } from "../../../../src/Reactions.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, font, leading, space } from "../../../../src/tokens.stylex.ts"

const styles = stylex.create({
	frame: { display: "grid", gap: space.md, inlineSize: "min(100%, 30rem)" },
	text: { margin: 0, fontSize: font.base, lineHeight: leading.prose, color: color.fg },
	meta: { fontSize: font.sm, color: color.faint },
})

const Message = UiSchema.TaggedEnum({
	ToggledReaction: { emoji: Schema.String, on: Schema.Boolean },
	ToggledReactionPicker: { open: Schema.Boolean },
})

export const ShipReactions = Html.component({
	name: "ShipReactions",
	model: Schema.Struct({ reactions: Schema.Array(Reaction), picker: Schema.Boolean }),
	message: Message,
}).make({
	init: () => ({
		picker: false,
		reactions: [
			{ emoji: "🚀", count: 5, mine: false, names: ["Ben Okafor", "Mira Patel", "Scout", "Grace Hopper", "Alan Turing"] },
			{ emoji: "🎉", count: 2, mine: true, names: ["Ada Lovelace", "Mira Patel"] },
			{ emoji: "👀", count: 1, mine: false, names: ["Ben Okafor"] },
		],
	}),
	update: {
		// counts change at once; the app sends the reaction and corrects it if the server disagrees
		ToggledReaction: ($, { emoji, on }) => $.evolve({ reactions: (all) => toggleReaction(all, emoji, on, "Ada Lovelace"), picker: false }),
		ToggledReactionPicker: ($, { open }) => $.evolve({ picker: open }),
	},
	view: (h, { reactions, picker }) =>
		h.div.attrs(sx(styles.frame)).children(
			h.span.attrs(sx(styles.meta)).children("Mira Patel · 10:14 AM"),
			h.p.attrs(sx(styles.text)).children("Invoices v2 is live for every EU workspace. VAT shows once now."),
			Reactions(h, {
				reactions,
				onToggle: (emoji, on) => Message.ToggledReaction({ emoji, on }),
				picker: { id: "ship-reactions", open: picker, onOpenChange: (open) => Message.ToggledReactionPicker({ open }) },
			}),
		),
})

export const example = {
	title: "Chips and picker",
	description: "The picker searches by name (\"party\", \"tada\") and browses by category. Reactions you've already used are marked, and picking one again takes it back.",
}
