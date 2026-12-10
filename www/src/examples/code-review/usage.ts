import { UiSchema } from "effect/ui"
import type { Html } from "effect/ui/html"
import { Schema } from "effect"
import type { Outcome } from "../../../../src/domain/Outcome.ts"
import { DiffSide } from "../../../../src/Diff.ts"
import { DiffReview, type ReviewComment, type ReviewFile } from "../../../../src/DiffReview.ts"

const Message = UiSchema.TaggedEnum({
	RequestedAddCommentReview: { path: Schema.String, side: DiffSide, line: Schema.Number, body: Schema.String },
	RequestedDeleteCommentReview: { comment: Schema.String },
	RequestedSendReview: {},
	RequestedLayoutReview: { layout: Schema.Literals(["unified", "split"]) },
})

// your app keeps the comments: drafts until Send, then sent, then addressed with the agent's reply
export const Review = (h: Html.H<typeof Message.Type>, files: ReadonlyArray<ReviewFile>, comments: ReadonlyArray<ReviewComment>, outcome: Outcome | null) =>
	DiffReview(h, {
		props: { id: "ws-4", files, comments, can: ["comment", "send"], outcome },
		onEmit: {
			RequestedAddComment: ({ path, side, line, body }) => Message.RequestedAddCommentReview({ path, side, line, body }),
			RequestedDeleteComment: ({ comment }) => Message.RequestedDeleteCommentReview({ comment }),
			RequestedSend: () => Message.RequestedSendReview(),
			RequestedLayout: ({ layout }) => Message.RequestedLayoutReview({ layout }),
			RequestedViewed: () => undefined,
			RequestedOpen: () => undefined,
			RequestedVerdict: () => undefined,
		},
	})
