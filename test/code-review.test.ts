import { describe, it } from "vitest"
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing"
import { Story } from "effect/ui/testing"
import { DiffReview, DiffReviewEvents, DiffReviewMessage, type DiffReviewProps } from "../src/DiffReview.ts"

const props: DiffReviewProps = {
	id: "ws-1",
	files: [{ path: "src/retry.ts", before: "export const tries = 1\n", after: "export const tries = 3\n" }],
	comments: [{ id: "c1", path: "src/retry.ts", side: "after", line: 1, body: "Why three?", author: "Rohan", state: "draft" }],
	can: ["comment", "send"],
}

describe("code review in the browser", () => {
	it("adds a comment on a line and sends the drafts as one review", () => {
		Story.start(DiffReview, props).send(DiffReviewMessage.RequestedCommentFiles({ path: "src/retry.ts", side: "after", line: 1 }))
			.send(DiffReviewMessage.UpdatedDraft({ text: "Make it two." }))
			.send(DiffReviewMessage.ClickedAdd())
			.emitted(DiffReviewEvents.RequestedAddComment({ id: "ws-1", path: "src/retry.ts", side: "after", line: 1, body: "Make it two." }))
		HtmlScene.start(DiffReview, props).click(HtmlLocator.role("button", { name: "Send to agent" }))
			.emitted(DiffReviewEvents.RequestedSend({ id: "ws-1", comments: ["c1"] }))
	})
})
