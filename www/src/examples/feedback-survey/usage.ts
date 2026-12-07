import type { Html } from "effect/ui/html"
import { FeedbackSurvey } from "../../../../src/FeedbackSurvey.ts"

export const Survey = <M>(h: Html.H<M>, open: boolean, sent: boolean, answer: (score: number, comment: string) => M, close: () => M) =>
	FeedbackSurvey(h, {
		props: { open, sent, scale: "recommend" },
		onEmit: {
			RequestedSubmit: ({ score, comment }) => answer(score, comment),
			RequestedDismiss: () => close(),
		},
	})
