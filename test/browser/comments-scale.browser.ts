import { afterEach, describe, expect, it } from "vitest"
import { userEvent } from "vitest/browser"
import { Comments, type CommentsProps } from "../../src/Comments.ts"
import type { Actor } from "../../src/domain/Actor.ts"
import type { CommentThread } from "../../src/domain/Comment.ts"
import { mount, until } from "./harness.ts"

// A discussion of 500 comments: typing a new one costs about what it costs under four, because the
// comments at rest aren't built again on every key.

let dispose = async () => {}
afterEach(() => dispose())

const ada: Actor = { id: "ada", name: "Ada Lovelace", kind: "person" }
const alan: Actor = { id: "alan", name: "Alan Turing", kind: "person" }
const mentionables = [ada, alan]

const threads = (count: number): ReadonlyArray<CommentThread> =>
	Array.from({ length: count }, (_, t) => ({
		id: `t${t}`,
		comments: Array.from({ length: 4 }, (_, c) => ({
			id: `c${t}-${c}`,
			actor: c % 2 === 0 ? alan : ada,
			at: new Date(Date.UTC(2026, 9, 1) + (t * 4 + c) * 3_600_000).toISOString(),
			body: c === 1 ? "Here's the plan:\n\n1. Dual-write\n2. Backfill\n3. Switch reads" : `@Ada Lovelace the **retry** handler again, see \`sync.ts\` (${t}.${c}).`,
		})),
	}))

/** Milliseconds to type 20 letters into the new comment's box. */
const typing = async (count: number) => {
	const props: CommentsProps = { label: "Comments", me: ada, mentionables, threads: threads(count), can: ["comment", "react"], now: "2026-12-01T00:00:00Z" }
	const mounted = mount(Comments, props, { height: 800 })
	dispose = mounted.dispose
	await until(() => mounted.root.querySelectorAll("article").length === count * 4, "the comments show")
	// every box is the kit's editor once its code arrives: a reply under each discussion, and the new one's last
	const boxes = () => mounted.root.querySelectorAll<HTMLElement>('[contenteditable="true"]')
	await until(() => boxes().length === count + 1, "the boxes are editors")
	const last = boxes()[boxes().length - 1]!
	// 500 comments leave a quarter second of settling after they show; typing is timed once the page
	// is idle, or the long discussion's clock starts with that work still running
	await new Promise<void>((resolve) => requestIdleCallback(() => resolve()))
	await userEvent.click(last)
	const started = performance.now()
	await userEvent.type(last, "abcdefghijklmnopqrst")
	await until(() => last.isConnected && last.textContent === "abcdefghijklmnopqrst", "the letters are in")
	const took = performance.now() - started
	await mounted.dispose()
	dispose = async () => {}
	return took
}

describe("comments at scale", () => {
	it("types into a 500-comment discussion about as fast as into a short one", async () => {
		const short = await typing(1)
		const long = await typing(125)
		// built again on every key, the long one took 10 times as long and more
		expect(long).toBeLessThan(short * 3 + 200)
	})
})
