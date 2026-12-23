import { Locator, Play } from "effect/ui/testing"
import { Effect } from "effect"
import { describe, expect, it } from "vitest"
import { DiffReviewEvents, type DiffReviewProps } from "../../src/DiffReview.core.ts"
import { DiffReview, PHONE_LINES } from "../../src/native/DiffReview.ts"
import { role, run } from "./native.ts"

// Code review on a phone: the browser's core (../../src/DiffReview.core.ts), commented on by touch.

const press = { x: 0, y: 0 }

const props: DiffReviewProps = {
	id: "ws-1",
	files: [
		{ path: "src/retry.ts", before: "export const tries = 1\nexport const wait = 0\n", after: "export const tries = 3\nexport const wait = 1000\n" },
		{ path: "test/retry.test.ts", before: "", after: "test(\"retries\", () => {})\n", status: "added" },
	],
	comments: [{ id: "c1", path: "src/retry.ts", side: "after", line: 2, body: "Back off, don't wait a flat second.", author: "Rohan", state: "draft" }],
	can: ["comment", "send"],
}

describe("code review on native", () => {
	it("shows each file's change, comments on a tapped line and sends the drafts as one review", () =>
		run(Effect.gen(function* () {
			const play = yield* Play.make(DiffReview, props)
			yield* play.expect(Locator.text("retry.ts")).toExist()
			yield* play.expect(Locator.text("export const tries = 3")).toExist()
			yield* play.expect(Locator.text("1 comment on 1 file ", { exact: false })).toExist()
			yield* play.fire(role("button", { name: "Added 1: export const tries = 3" }), "press", press)
			yield* play.fire(Locator.testId("review-draft"), "input", { value: "Three is a lot for a webhook." })
			yield* play.fire(role("button", { name: "Add comment" }), "press", press)
			expect(play.root.emitted).toEqual([DiffReviewEvents.RequestedAddComment({ id: "ws-1", path: "src/retry.ts", side: "after", line: 1, body: "Three is a lot for a webhook." })])
			yield* play.fire(role("button", { name: "Send to agent" }), "press", press)
			expect(play.root.emitted.at(-1)).toEqual(DiffReviewEvents.RequestedSend({ id: "ws-1", comments: ["c1"] }))
		})))

	it("requests changes with the summary and the drafts, and won't let a person approve their own change", () =>
		run(Effect.gen(function* () {
			const play = yield* Play.make(DiffReview, { ...props, can: ["comment", "verdict"] })
			yield* play.expect(role("button", { name: "Send to agent" })).toBeAbsent()
			yield* play.fire(Locator.testId("review-summary"), "input", { value: "Fewer retries, please." })
			yield* play.fire(Locator.testId("verdict-changes"), "press", press)
			expect(play.root.emitted.at(-1)).toEqual(DiffReviewEvents.RequestedVerdict({ id: "ws-1", verdict: "changes", summary: "Fewer retries, please.", comments: ["c1"] }))
			const own = yield* Play.make(DiffReview, { ...props, can: ["verdict"], own: true })
			yield* own.expect(Locator.text("It’s your change: you can only comment.")).toExist()
			// Approve and Request changes are disabled: a press reaches nothing
			const pressed = yield* Effect.exit(own.fire(Locator.testId("verdict-approve"), "press", press))
			expect(pressed._tag).toBe("Failure")
			expect(own.root.emitted).toEqual([])
		})))

	it("folds a file marked viewed, and shows one that changed since", () =>
		run(Effect.gen(function* () {
			const play = yield* Play.make(DiffReview, { ...props, can: ["comment", "view"], viewed: { "src/retry.ts": "viewed", "test/retry.test.ts": "changed" } })
			yield* play.expect(Locator.text("export const tries = 3")).toBeAbsent()
			yield* play.expect(Locator.text("Changed since you viewed it")).toExist()
			yield* play.fire(Locator.testId("viewed-src/retry.ts"), "press", press)
			expect(play.root.emitted).toEqual([DiffReviewEvents.RequestedViewed({ id: "ws-1", path: "src/retry.ts", viewed: false })])
			yield* play.fire(Locator.testId("viewed-test/retry.test.ts"), "press", press)
			expect(play.root.emitted.at(-1)).toEqual(DiffReviewEvents.RequestedViewed({ id: "ws-1", path: "test/retry.test.ts", viewed: true }))
		})))

	it("opens a file where its change starts, and copies its path", () =>
		run(Effect.gen(function* () {
			const play = yield* Play.make(DiffReview, { ...props, can: ["open", "copy"] })
			yield* play.expect(role("button", { name: "Copy the path of src/retry.ts" })).toExist()
			yield* play.fire(Locator.testId("open-src/retry.ts"), "press", press)
			expect(play.root.emitted).toEqual([DiffReviewEvents.RequestedOpen({ id: "ws-1", path: "src/retry.ts", line: 1 })])
			const closed = yield* Play.make(DiffReview, props)
			yield* closed.expect(Locator.testId("open-src/retry.ts")).toBeAbsent()
			yield* closed.expect(role("button", { name: "Copy the path of src/retry.ts" })).toBeAbsent()
		})))

	it("opens a line's thread, deletes a draft, and shows a refused send", () =>
		run(Effect.gen(function* () {
			const play = yield* Play.make(DiffReview, { ...props, outcome: { _tag: "Refused", request: "send", reason: "The agent is busy." } })
			yield* play.expect(role("alert", { name: "The agent is busy." })).toExist()
			yield* play.fire(role("button", { name: "Added 2: export const wait = 1000, 1 comment" }), "press", press)
			yield* play.expect(Locator.text("Back off, don't wait a flat second.")).toExist()
			yield* play.fire(role("button", { name: "Delete this draft comment" }), "press", press)
			expect(play.root.emitted).toEqual([DiffReviewEvents.RequestedDeleteComment({ id: "ws-1", comment: "c1" })])
		})))

	it("reads without writing when the person can't comment, and folds a huge file", () =>
		run(Effect.gen(function* () {
			const huge = Array.from({ length: PHONE_LINES + 50 }, (_, i) => `line ${i}`).join("\n")
			const play = yield* Play.make(DiffReview, { ...props, comments: [], can: [], files: [{ path: "big.txt", before: "", after: huge, status: "added" }] })
			yield* play.expect(role("button", { name: "Added 1: line 0" })).toBeAbsent()
			yield* play.expect(Locator.text("50 lines more")).toExist()
		})))

	it("draws only the files near the view of a three-hundred-file change when it scrolls itself", () =>
		run(Effect.gen(function* () {
			const files = Array.from({ length: 300 }, (_, i) => ({ path: `src/case-${i}.ts`, before: Array.from({ length: 60 }, (_, k) => `const a${k} = ${k}`).join("\n"), after: Array.from({ length: 60 }, (_, k) => `const a${k} = ${k + i}`).join("\n") }))
			const play = yield* Play.make(DiffReview, { ...props, comments: [], files, scroll: true })
			yield* play.expect(Locator.text("case-0.ts")).toExist()
			yield* play.expect(Locator.text("case-299.ts", { exact: false })).toBeAbsent()
			yield* play.expect(Locator.text("case-150.ts", { exact: false })).toBeAbsent()
		})))
})
