import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Reaction, Reactions } from "../../../../src/Reactions.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, font, leading, space } from "../../../../src/tokens.stylex.ts"

const styles = stylex.create({
	frame: { display: "grid", gap: space.md, inlineSize: "min(100%, 30rem)" },
	text: { margin: 0, fontSize: font.base, lineHeight: leading.prose, color: color.fg },
	meta: { fontSize: font.sm, color: color.faint },
})

const Message = UiSchema.TaggedEnum({ ToggledReaction: { emoji: Schema.String, on: Schema.Boolean } })

// An archived announcement: everyone sees who reacted, nobody can change it
export const ArchivedReactions = Html.component({
	name: "ArchivedReactions",
	model: Schema.Struct({ reactions: Schema.Array(Reaction) }),
	message: Message,
}).make({
	init: () => ({
		reactions: [
			{ emoji: "🎉", count: 12, mine: true, names: ["Ada Lovelace", "Lena Fischer", "Mira Patel"] },
			{ emoji: "🙏", count: 4, mine: false, names: ["Ben Okafor", "Grace Hopper", "Alan Turing", "Maya Chen"] },
		],
	}),
	// the chips are disabled, so this never arrives while the message is archived
	update: { ToggledReaction: ($) => $.model },
	view: (h, { reactions }) =>
		h.div.attrs(sx(styles.frame)).children(
			h.span.attrs(sx(styles.meta)).children("Omar Haddad · Nov 14 · archived"),
			h.p.attrs(sx(styles.text)).children("The Lisbon office closes for the holidays from December 23 to January 2."),
			Reactions(h, { can: [], reactions, onToggle: (emoji, on) => Message.ToggledReaction({ emoji, on }) }),
		),
})

export const example = {
	title: "Read-only",
	description: "Without `react` in `can`, the chips still say who reacted, but can't be pressed, and there's no picker.",
	order: 1,
}
