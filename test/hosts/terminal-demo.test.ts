import { OpenTuiPlay } from "@effect/ui-opentui/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { Effect } from "effect"
import { describe, expect, it } from "vitest"
import { App } from "../../examples/terminal/App.ts"

// The terminal demo: the three pieces on one screen, each with the keyboard when it should have it.
describe("UiContext in the terminal", () => {
	it("opens an issue, changes it from the palette, undoes, and asks about it in the chat", () =>
		Effect.gen(function* () {
			const play = yield* OpenTuiPlay.make(App, {})
			yield* play.pressKey("j")
			yield* play.pressKey("return")
			expect(play.root.text()).toContain("Export to CSV drops the last row · Todo")
			// Ctrl+K: the palette acts on the open issue
			yield* play.pressKey("k", { ctrl: true })
			yield* play.type("assign")
			yield* play.pressKey("return")
			yield* play.type("scout")
			yield* play.pressKey("return")
			yield* play.expect(Locator.text("ENG-15 assigned to Scout", { exact: false })).toExist()
			yield* play.pressKey("z")
			yield* play.expect(Locator.text("ENG-15 assigned to Scout", { exact: false })).toBeAbsent()
			// the list's keys stay quiet while the chat has the keyboard
			yield* play.pressKey("tab")
			yield* play.type("e")
			yield* play.expect(Locator.text("Marked done: ENG-15", { exact: false })).toBeAbsent()
			yield* play.type(" is it blocked?")
			yield* play.pressKey("return")
			yield* play.expect(Locator.text("e is it blocked?")).toExist()
			yield* play.expect(Locator.text("Thinking…")).toExist()
			expect(play.root.text()).toContain("esc stop")
		}).pipe(Effect.scoped, Effect.provide(TestHost.layer()), Effect.runPromise))
})
