import { Locator, Play } from "effect/ui/testing"
import { Effect } from "effect"
import { describe, expect, it } from "vitest"
import { AskEvents, type AskProps } from "../../src/Ask.core.ts"
import { Ask } from "../../src/native/Ask.ts"
import { role, run } from "./native.ts"

// The question on a phone: the browser's core (../../src/Ask.core.ts), answered by touch.

const press = { x: 0, y: 0 }
const scout = { id: "scout", name: "Scout", kind: "agent" } as const

const budget: AskProps = {
	id: "budget",
	question: "What's the monthly budget for ads?",
	detail: "I'll split it across the three campaigns.",
	actor: scout,
	input: { kind: "number", unit: "USD", min: 100, max: 5000 },
	can: ["answer"],
}

const channels: AskProps = {
	id: "channels",
	question: "Where should I post the summary?",
	actor: scout,
	options: [
		{ value: "ops", label: "#ops", description: "The whole team" },
		{ value: "leads", label: "#leads" },
		{ value: "dm", label: "Only to me" },
	],
	multiple: true,
	can: ["answer"],
}

describe("question on native", () => {
	it("checks a typed answer before it goes, and keeps the text", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Ask, budget)
				yield* play.expect(role("heading", { name: "What's the monthly budget for ads?" })).toExist()
				yield* play.expect(Locator.text("Scout asks")).toExist()
				const field = Locator.testId("ask-budget-field")
				yield* play.fire(field, "input", { value: "50" })
				yield* play.fire(role("button", { name: "Answer" }), "press", press)
				yield* play.expect(Locator.text("Enter a number from 100 to 5000.")).toExist()
				expect(play.root.emitted).toEqual([])
				yield* play.fire(field, "input", { value: "1,200" })
				yield* play.fire(field, "submit", { value: "1,200" })
				expect(play.root.emitted).toEqual([AskEvents.RequestedAnswer({ value: "1200", request: "budget:1" })])
			}),
		))

	it("picks several options in their order, then sends", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Ask, channels)
				yield* play.fire(role("button", { name: "Send" }), "press", press)
				yield* play.expect(Locator.text("Pick at least one.")).toExist()
				yield* play.fire(role("checkbox", { name: "Only to me" }), "press", press)
				yield* play.fire(role("checkbox", { name: "#ops, The whole team" }), "press", press)
				yield* play.expect(Locator.text("2 picked")).toExist()
				yield* play.fire(role("button", { name: "Send" }), "press", press)
				expect(play.root.emitted).toEqual([AskEvents.RequestedAnswer({ value: "ops, dm", values: ["ops", "dm"], request: "channels:1" })])
			}),
		))

	it("shows the answer and who gave it, and who may answer when it isn't you", () =>
		run(
			Effect.gen(function* () {
				const done = yield* Play.make(Ask, { ...channels, answer: { value: "ops", actor: { id: "bea", name: "Bea Navarro", kind: "person" } } })
				yield* done.expect(Locator.text("#ops", { exact: false })).toExist()
				yield* done.expect(role("checkbox", { name: "Only to me" })).toBeAbsent()
				const other = yield* Play.make(Ask, { ...budget, can: [], whoMayAnswer: "Only Bea can answer" })
				yield* other.expect(Locator.text("Only Bea can answer")).toExist()
				yield* other.expect(Locator.testId("ask-budget-field")).toBeAbsent()
			}),
		))
})
