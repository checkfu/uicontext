import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { FeedbackSurvey } from "../../../../src/FeedbackSurvey.ts"
import { sx } from "../../../../src/Sx.ts"
import { space } from "../../../../src/tokens.stylex.ts"
import { germanLabel } from "../_shared/worst-data.ts"

const styles = stylex.create({ wrap: { display: "grid", gap: space.xl, inlineSize: "min(100%, 20rem)" } })

// a narrow panel that puts the eleven scores in two rows, a long question, end words with nowhere
// to break, and Arabic digits and words
const Message = UiSchema.TaggedEnum({ Answered: { which: Schema.String }, Closed: { which: Schema.String } })

export const FeedbackSurveyWorstCase = Html.component({
	name: "FeedbackSurveyWorstCase",
	model: Schema.Struct({ sent: Schema.Array(Schema.String) }),
	message: Message,
}).make({
	init: () => ({ sent: [] }),
	update: { Answered: ($, { which }) => $.evolve({ sent: [...$.model.sent, which] }), Closed: ($) => $.model },
	view: (h, { sent }) =>
		h.div.attrs(sx(styles.wrap)).children(
			FeedbackSurvey(h, {
				key: "long",
				props: {
					open: true,
					inline: true,
					sent: sent.includes("long"),
					id: "worst-feedback",
					question: "How likely are you to recommend Northwind Industries Holdings’ freight scheduling and carrier management platform to a friend or colleague in logistics?",
					lowWord: germanLabel,
					highWord: "Außerordentlich wahrscheinlich",
					followUp: "What’s the one thing that would most change your score, and why does it matter to your team?",
				},
				onEmit: { RequestedSubmit: () => Message.Answered({ which: "long" }), RequestedDismiss: () => Message.Closed({ which: "long" }) },
			}),
			FeedbackSurvey(h, {
				key: "ar",
				props: { open: true, inline: true, sent: sent.includes("ar"), id: "worst-feedback-ar", locale: "ar-EG", question: "ما مدى احتمال أن توصي بنا لصديق؟", lowWord: "غير محتمل", highWord: "محتمل جدًا" },
				onEmit: { RequestedSubmit: () => Message.Answered({ which: "ar" }), RequestedDismiss: () => Message.Closed({ which: "ar" }) },
			}),
		),
})

export const example = { title: "Worst case" }
