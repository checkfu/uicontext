import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { FeedbackSurvey } from "../../../../src/FeedbackSurvey.ts"

const Message = UiSchema.TaggedEnum({ Answered: {}, Closed: {} })

// the question at the end of a support chat, in the chat's panel
export const SupportSatisfaction = Html.component({
	name: "SupportSatisfaction",
	model: Schema.Struct({ open: Schema.Boolean, sent: Schema.Boolean }),
	message: Message,
}).make({
	init: () => ({ open: true, sent: false }),
	update: { Answered: ($) => $.evolve({ sent: true }), Closed: ($) => $.evolve({ open: false }) },
	view: (h, { open, sent }) =>
		FeedbackSurvey(h, {
			key: "support",
			props: { open, sent, inline: true, scale: "satisfied", question: "How satisfied are you with Priya's help?", followUp: "Anything we could have done better?", id: "support-feedback" },
			onEmit: { RequestedSubmit: () => Message.Answered(), RequestedDismiss: () => Message.Closed() },
		}),
})

export const example = { title: "How satisfied", description: "`scale: \"satisfied\"` asks 1 to 5; `inline` puts it in a panel.", order: 1 }
