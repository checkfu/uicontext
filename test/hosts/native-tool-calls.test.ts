import { Locator, Play } from "effect/ui/testing"
import { Effect } from "effect"
import { describe, it } from "vitest"
import type { ToolCallGroupProps } from "../../src/ToolCallGroup.core.ts"
import { ToolCallGroup } from "../../src/native/ToolCallGroup.ts"
import { role, run } from "./native.ts"

// Tool calls on a phone: the browser's core (../../src/ToolCallGroup.core.ts), folded into a sentence.

const press = { x: 0, y: 0 }

const done: ToolCallGroupProps = {
	id: "t1",
	calls: [
		{ id: "a", kind: "read", target: "src/webhooks/send.ts", status: "succeeded", duration: 300 },
		{ id: "b", kind: "edit", target: "src/webhooks/send.ts", status: "succeeded", additions: 12, deletions: 4 },
		{ id: "c", kind: "run", target: "bun test webhooks", status: "failed", duration: 2400, output: "1 failed: retries three times" },
	],
}

describe("tool calls on native", () => {
	it("folds finished calls into one sentence and opens them on a tap", () =>
		run(Effect.gen(function* () {
			const play = yield* Play.make(ToolCallGroup, done)
			yield* play.expect(Locator.text("Read 1 file, edited 1 file, ran 1 command")).toExist()
			yield* play.expect(Locator.text("bun test webhooks")).toBeAbsent()
			yield* play.fire(role("button", { name: "Read 1 file, edited 1 file, ran 1 command, 1 failed" }), "press", press)
			yield* play.expect(Locator.text("bun test webhooks")).toExist()
			yield* play.expect(Locator.text("1 failed: retries three times")).toExist()
			yield* play.expect(Locator.text("+12")).toExist()
		})))

	it("stays open while a call runs and says what's happening", () =>
		run(Effect.gen(function* () {
			const play = yield* Play.make(ToolCallGroup, { id: "t2", calls: [done.calls[0]!, { id: "d", kind: "run", target: "bun test", status: "running" }] })
			yield* play.expect(Locator.text("Running bun test…")).toExist()
			yield* play.expect(Locator.text("src/webhooks/send.ts")).toExist()
		})))

	it("says a lone running call once, in its header", () =>
		run(Effect.gen(function* () {
			const play = yield* Play.make(ToolCallGroup, { id: "t3", calls: [{ id: "d", kind: "run", target: "bun run typecheck", status: "running" }] })
			yield* play.expect(Locator.text("Running bun run typecheck…")).toExist()
			yield* play.expect(Locator.text("bun run typecheck", { exact: true })).toBeAbsent()
		})))
})
