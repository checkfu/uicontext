import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Avatar } from "../../../../src/Avatar.ts"
import { HoverCard, hoverCardClosed, HoverCardState } from "../../../../src/HoverCard.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, font, leading, space } from "../../../../src/tokens.stylex.ts"
import { ada, ben, priya } from "../_shared/people.ts"
import { Schema } from "effect"

const styles = stylex.create({
	comment: { margin: 0, maxInlineSize: "34rem", fontSize: font.base, lineHeight: leading.prose, color: color.fg },
	card: { display: "grid", gridTemplateColumns: "auto minmax(0, 1fr)", columnGap: space.md, rowGap: space.xs, alignItems: "center" },
	name: { fontWeight: 600, overflowWrap: "anywhere" },
	role: { fontSize: font.sm, color: color.muted },
	details: { gridColumnStart: "1", gridColumnEnd: "-1", display: "grid", gap: space.xxs, marginBlockStart: space.sm, fontSize: font.sm, color: color.muted },
})

const people = {
	ada: { ...ada, role: "Staff engineer · Payments", time: "9:42 in London", status: "Reviewing the refunds RFC" },
	ben: { ...ben, role: "Product designer · Checkout", time: "4:42 in Lagos", status: "Away until Monday" },
	priya: { ...priya, role: "Engineering manager · Payments", time: "14:12 in Bengaluru", status: "In a meeting until 15:00" },
} as const

const Message = UiSchema.TaggedEnum({ ChangedPreview: { preview: HoverCardState } })

// a comment's @mentions: rest the pointer on a name, or Tab to it, to see who it is
export const MentionPreview = Html.component({
	name: "MentionPreview",
	model: Schema.Struct({ preview: HoverCardState }),
	message: Message,
}).make({
	init: () => ({ preview: hoverCardClosed }),
	update: { ChangedPreview: ($, { preview }) => $.evolve({ preview }) },
	view: (h, model) =>
		HoverCard(h, {
			state: model.preview,
			onStateChange: (preview) => Message.ChangedPreview({ preview }),
			card: (id) => {
				const person = people[id as keyof typeof people]
				return h.div.attrs(sx(styles.card)).children(
					Avatar(h, { ...person, size: "lg", decorative: true }),
					h.div.children(h.div.attrs(sx(styles.name)).children(person.name), h.div.attrs(sx(styles.role)).children(person.role)),
					h.div.attrs(sx(styles.details)).children(h.span.children(person.status), h.span.children(person.time)),
				)
			},
			view: (link) =>
				h.p.attrs(sx(styles.comment)).children(
					"Refunds over $500 still need a second approver. ",
					link(h.a.attr("href", "#people/ada"), "ada").children("@Ada Lovelace"),
					" can you check the ledger side, and ",
					link(h.a.attr("href", "#people/ben"), "ben").children("@Ben Okafor"),
					" the confirmation screen? ",
					link(h.a.attr("href", "#people/priya"), "priya").children("@Priya Raman"),
					" for the rollout date.",
				),
		}),
})

export const example = { title: "People in a comment", uses: "avatar" }
