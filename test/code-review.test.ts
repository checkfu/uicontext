import { describe, expect, it } from "vitest"
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing"
import { Story } from "effect/ui/testing"
import { DiffReview, DiffReviewEvents, DiffReviewMessage, type DiffReviewProps } from "../src/DiffReview.ts"
import { textFingerprint, viewedStates } from "../src/domain/Diff.ts"
import { type ReviewComment, verdictProblem } from "../src/DiffReview.core.ts"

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

	it("marks a file viewed as it reads now, and knows when it changed since", () => {
		const files = props.files
		expect(viewedStates({ "src/retry.ts": textFingerprint(files[0]!.after) }, files)).toEqual({ "src/retry.ts": "viewed" })
		expect(viewedStates({ "src/retry.ts": textFingerprint("export const tries = 2\n") }, files)).toEqual({ "src/retry.ts": "changed" })
		expect(viewedStates({}, files)).toEqual({})
		const viewing = { ...props, can: ["comment", "send", "view"] as const }
		Story.start(DiffReview, viewing).send(DiffReviewMessage.ToggledViewed({ path: "src/retry.ts", viewed: true }))
			.emitted(DiffReviewEvents.RequestedViewed({ id: "ws-1", path: "src/retry.ts", viewed: true }))
	})
})

describe("code review verdict", () => {
	const base: { readonly comments: ReadonlyArray<ReviewComment> } = { comments: [] }
	it("approves with nothing written, but asks for a summary or a comment to request changes or comment", () => {
		expect(verdictProblem(base, "approve", "")).toBeNull()
		expect(verdictProblem(base, "changes", "  ")).toBe("empty")
		expect(verdictProblem(base, "changes", "Round the fee down")).toBeNull()
		expect(verdictProblem({ comments: [{ id: "c", path: "a.ts", side: "after", line: 1, body: "x", author: "You", state: "draft" }] }, "comment", "")).toBeNull()
	})
	it("never lets a person approve or send back their own change", () => {
		expect(verdictProblem({ ...base, own: true }, "approve", "Looks good")).toBe("own")
		expect(verdictProblem({ ...base, own: true }, "changes", "Fix it")).toBe("own")
		expect(verdictProblem({ ...base, own: true }, "comment", "Note")).toBeNull()
	})
})
