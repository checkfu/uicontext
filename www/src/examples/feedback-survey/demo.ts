import { Command, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Schema } from "effect"
import { Button } from "../../../../src/Button.ts"
import { FeedbackSurvey, netPromoterScore } from "../../../../src/FeedbackSurvey.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, corner, font, space, stroke } from "../../../../src/tokens.stylex.ts"

const styles = stylex.create({
	// a page of its own: the survey sits at this frame's bottom corner, as it would the window's
	page: {
		position: "relative",
		transform: "translateZ(0)",
		display: "grid",
		alignContent: "start",
		justifyItems: "start",
		gap: space.md,
		inlineSize: "min(100%, 44rem)",
		minBlockSize: "28rem",
		padding: space.lg,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.card,
		backgroundColor: color.app,
		overflow: "hidden",
		fontSize: font.sm,
		color: color.fg,
	},
	muted: { margin: 0, color: color.muted },
})

const Message = UiSchema.TaggedEnum({
	Asked: {},
	Answered: { score: Schema.Number, comment: Schema.String },
	Saved: {},
	Closed: {},
})

// stands in for the server
const Save = Command.make("FeedbackDemo.Save", {}, () => Effect.sleep("600 millis").pipe(Effect.as(Message.Saved())))

export const AskForFeedback = Html.component({
	name: "AskForFeedback",
	model: Schema.Struct({ open: Schema.Boolean, busy: Schema.Boolean, sent: Schema.Boolean, scores: Schema.Array(Schema.Number) }),
	message: Message,
}).make({
	init: () => ({ open: true, busy: false, sent: false, scores: [10, 9, 9, 8, 6, 10, 3, 9] }),
	update: {
		Asked: ($) => $.evolve({ open: true, busy: false, sent: false }),
		Answered: ($, { score }) => $.evolve({ busy: true, scores: [...$.model.scores, score] }).run(Save.make()),
		Saved: ($) => $.evolve({ busy: false, sent: true }),
		Closed: ($) => $.evolve({ open: false }),
	},
	view: (h, { open, busy, sent, scores }) =>
		h.div.attrs(sx(styles.page)).children(
			h.p.attrs({ role: "status", ...sx(styles.muted) }).children(`Net Promoter Score ${netPromoterScore(scores)}, from ${scores.length} answers.`),
			Button(h).disabled(open).on("click", Message.Asked()).children("Ask again"),
			FeedbackSurvey(h, {
				key: "survey",
				props: { open, busy, sent, followUp: "What would make it a 10?" },
				onEmit: { RequestedSubmit: ({ score, comment }) => Message.Answered({ score, comment }), RequestedDismiss: () => Message.Closed() },
			}),
		),
})

export const example = { title: "How likely to recommend", description: "Pick a score and the follow-up opens; Send, and thanks take its place. The score above counts every answer." }
