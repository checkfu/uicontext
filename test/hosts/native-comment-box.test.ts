import { Locator, TestHost } from "effect/ui/testing"
import { Effect } from "effect"
import { describe, expect, it } from "vitest"
import type { CommentsProps } from "../../src/Comments.core.ts"
import type { Actor } from "../../src/domain/Actor.ts"
import { Comments } from "../../src/native/Comments.ts"
import { run } from "./native.ts"

// The phone's comment box: a plain field until the editor's code arrives, then the editor with the
// same words. Its own file, so the editor's module hasn't loaded yet when the test mounts.

const ada: Actor = { id: "ada", name: "Ada Lovelace", kind: "person" }
const alan: Actor = { id: "alan", name: "Alan Turing", kind: "person" }
const press = { x: 0, y: 0 }

const comments: CommentsProps = {
	label: "Comments on ENG-12",
	me: ada,
	mentionables: [ada, alan],
	threads: [{ id: "th1", comments: [{ id: "c1", actor: alan, body: "Can we ship?", at: "2026-12-04T09:00:00Z" }] }],
}

describe("comment box on native", () => {
	it("keeps what was typed in the plain field while the editor loads, then writes in the editor", () =>
		run(
			Effect.gen(function* () {
				const root = yield* TestHost.mount(Comments, comments)
				// before the editor's code arrives, the plain field takes the words
				Locator.fire(root.get(Locator.testId("comment-box-th1")), "input", { value: "**Ship** it" })
				yield* TestHost.settle
				expect(root.all(Locator.testId("comment-box-th1"))).toHaveLength(0)
				// the editor's first line holds them, bold and all
				const line = root.get(Locator.testId("text-comment-box-th1.0-0")) as { readonly props?: { readonly accessibilityLabel?: unknown } }
				expect(line.props?.accessibilityLabel).toBe("Ship it")
				Locator.fire(root.get(Locator.testId("post-th1")), "press", press)
				yield* TestHost.settle
				expect(root.emitted.find((e) => e._tag === "RequestedPost")).toMatchObject({ thread: "th1", body: "**Ship** it" })
			}),
		))

})
