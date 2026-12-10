import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Suggest, SuggestStatus } from "../../../../src/Suggest.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, corner, font, leading, space, family } from "../../../../src/tokens.stylex.ts"
import { only } from "../../../../src/Emit.ts"

const styles = stylex.create({
	frame: { inlineSize: "min(100%, 30rem)" },
	diff: {
		margin: 0,
		padding: space.md,
		borderRadius: corner.control,
		backgroundColor: color.raised,
		fontFamily: family.mono,
		fontSize: font.xs,
		lineHeight: leading.prose,
		overflowX: "auto",
		whiteSpace: "pre",
	},
	removed: { color: color.danger },
	added: { color: color.success },
})

const Message = UiSchema.TaggedEnum({ AnsweredOffer: { status: SuggestStatus } })

export const ScheduleOffer = Html.component({
	name: "ScheduleOffer",
	model: Schema.Struct({ status: SuggestStatus }),
	message: Message,
}).make({
	init: () => ({ status: "pending" }),
	update: { AnsweredOffer: ($, { status }) => $.evolve({ status }) },
	view: (h, { status }) =>
		h.div.attrs(sx(styles.frame)).children(Suggest(h, {
			props: {
				agentId: "suggest-offer",
				id: "standup-move",
				layout: "card",
				title: "Move Thursday's standup so Lena can join?",
				field: "Calendar",
				value: { value: "move", label: "Move it" },
				status,
				reason: "Lena has a customer call 9:30–10:15 every Thursday this month.",
				source: "Juno",
				acceptLabel: "Move it",
				dismissLabel: "Keep 9:45",
				actions: [{ id: "mute", label: "Don't suggest calendar changes" }],
			},
			onEmit: only({
				RequestedAccept: () => Message.AnsweredOffer({ status: "accepted" }),
				RequestedDismiss: () => Message.AnsweredOffer({ status: "dismissed" }),
			}),
			// the change itself, for the person to check before accepting
			slots: {
				detail: h.pre.attrs(sx(styles.diff)).children(
					h.span.attrs(sx(styles.removed)).children("− Thu 9:45–10:00  Standup\n"),
					h.span.attrs(sx(styles.added)).children("+ Thu 10:30–10:45 Standup"),
				),
			},
		})),
})

export const example = {
	title: "An offer, with the change",
	description: "As a card, a suggestion holds a bigger proposal and shows the change in its `detail` slot.",
	order: 1,
}
