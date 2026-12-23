import { Locator, Play } from "effect/ui/testing"
import { Effect } from "effect"
import { describe, expect, it } from "vitest"
import { InlineAiEvents, type InlineAiProps } from "../../src/InlineAi.core.ts"
import { InlineAi } from "../../src/native/InlineAi.ts"
import { role, run } from "./native.ts"

// Inline AI on a phone: the browser's core (../../src/InlineAi.core.ts), answered by touch.

const press = { x: 0, y: 0 }

const props: InlineAiProps = {
	id: "w1",
	status: "idle",
	result: "",
	presets: [{ id: "summarize", label: "Summarize", prompt: "Summarize it", group: "Write" }],
	keepOptions: [{ id: "replace", label: "Replace selection" }, { id: "below", label: "Insert below" }],
}

describe("inline AI on native", () => {
	it("runs a quick action with a press", () =>
		run(Effect.gen(function* () {
			const play = yield* Play.make(InlineAi, props)
			yield* play.fire(role("button", { name: "Summarize" }), "press", press)
			expect(play.root.emitted).toEqual([InlineAiEvents.RequestedGenerate({ id: "w1", prompt: "Summarize it", preset: "summarize" })])
		})))

	it("keeps a proposal each way, once, and discards", () =>
		run(Effect.gen(function* () {
			const play = yield* Play.make(InlineAi, { ...props, status: "proposed", original: "Long words here.", result: "Short." })
			yield* play.expect(Locator.text("Long words here.")).toExist()
			yield* play.fire(role("button", { name: "Insert below" }), "press", press)
			expect(play.root.emitted).toEqual([InlineAiEvents.RequestedKeep({ id: "w1", option: "below" })])
			// the same answer isn't sent to be kept twice
			yield* play.expect(Locator.make("Replace selection, disabled", (root) => Locator.elements(root).filter((n) => n.props?.accessibilityLabel === "Replace selection" && (n.props?.accessibilityState as { disabled?: boolean } | undefined)?.disabled === true))).toExist()
			yield* play.fire(role("button", { name: "Discard" }), "press", press)
			expect(play.root.emitted.at(-1)).toEqual(InlineAiEvents.RequestedDiscard({ id: "w1" }))
		})))

	it("names the prompt without drawing a second label under the sheet's title", () =>
		run(Effect.gen(function* () {
			const play = yield* Play.make(InlineAi, props)
			yield* play.expect(Locator.make("prompt named Ask AI", (root) => Locator.elements(root).filter((n) => n.props?.testID === "inline-ai-prompt-w1" && n.props?.accessibilityLabel === "Ask AI"))).toExist()
			yield* play.expect(Locator.text("Ask AI", { exact: false })).toBeAbsent()
		})))

	it("stops a run and says why one failed", () =>
		run(Effect.gen(function* () {
			const play = yield* Play.make(InlineAi, { ...props, status: "streaming", result: "Some words" })
			yield* play.fire(role("button", { name: "Stop" }), "press", press)
			expect(play.root.emitted).toEqual([InlineAiEvents.RequestedStop({ id: "w1" })])
			play.root.setProps({ ...props, status: "failed", notice: "The model is busy." })
			yield* play.expect(role("alert", { name: "The model is busy." })).toExist()
		})))
})
