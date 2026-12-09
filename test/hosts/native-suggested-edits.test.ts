import { Locator, Play } from "effect/ui/testing"
import { Effect } from "effect"
import { describe, expect, it } from "vitest"
import { SuggestedEditsEvents, type SuggestedEditsProps } from "../../src/SuggestedEdits.core.ts"
import { SuggestedEdits } from "../../src/native/SuggestedEdits.ts"
import { role, run } from "./native.ts"

// Suggested edits on a phone: the browser's core (../../src/SuggestedEdits.core.ts), answered by touch.

const press = { x: 0, y: 0 }
const line = (id: string, text: string) => ({ id, type: "paragraph" as const, content: [{ text }] })

const props: SuggestedEditsProps = {
	id: "sg",
	by: { id: "scribe", name: "Scribe", kind: "agent" },
	summary: "Tightened the first steps.",
	changes: [
		{ decision: "pending", change: { index: 0, kind: "changed", block: "a", after: "", before: line("a", "Old words."), next: line("a", "New words.") } },
		{ decision: "pending", conflict: "edited", change: { index: 1, kind: "removed", block: "b", after: "a", before: line("b", "Lunch."), next: null } },
	],
}

describe("suggested edits on native", () => {
	it("accepts one change once, then waits for the page", () =>
		run(Effect.gen(function* () {
			const play = yield* Play.make(SuggestedEdits, props)
			yield* play.expect(Locator.text("New words.")).toExist()
			yield* play.fire(role("button", { name: "Accept" }), "press", press)
			expect(play.root.emitted).toEqual([SuggestedEditsEvents.RequestedAccept({ id: "sg", index: 0, force: false })])
			yield* play.expect(Locator.text("Saving…")).toExist()
		})))

	it("takes a conflicting change only with Accept anyway, and settles the rest", () =>
		run(Effect.gen(function* () {
			const play = yield* Play.make(SuggestedEdits, props)
			yield* play.expect(Locator.text("The page changed here since.")).toExist()
			yield* play.fire(role("button", { name: "Accept anyway" }), "press", press)
			expect(play.root.emitted).toEqual([SuggestedEditsEvents.RequestedAccept({ id: "sg", index: 1, force: true })])
			yield* play.fire(role("button", { name: "Reject 1 left" }), "press", press)
			expect(play.root.emitted.at(-1)).toEqual(SuggestedEditsEvents.RequestedSettle({ id: "sg", how: "reject" }))
		})))
})
