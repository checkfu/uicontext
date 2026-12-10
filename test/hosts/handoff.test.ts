import { Locator, Play } from "effect/ui/testing"
import { Effect } from "effect"
import { describe, expect, it } from "vitest"
import { HandoffEvents, type HandoffOffer, handoffProblem, type HandoffProps } from "../../src/Handoff.core.ts"
import { Handoff } from "../../src/native/Handoff.ts"
import { role, run } from "./native.ts"

// Handing a record to an agent in another app: the browser's core (../../src/Handoff.core.ts), by touch.

const press = { x: 0, y: 0 }

const offers: ReadonlyArray<HandoffOffer> = [
	{ app: { id: "code", name: "Code" }, state: "ok", agents: [{ id: "builder", name: "Builder", goodAt: "Fixes bugs", coding: true }] },
	{ app: { id: "support", name: "Support" }, state: "ok", agents: [{ id: "concierge", name: "Concierge", goodAt: "Writes to customers", coding: false }] },
	{ app: { id: "docs", name: "Docs" }, state: "unreachable", agents: [] },
]

const props: HandoffProps = { id: "ENG-42", offers, repositories: ["web", "api"] }

describe("handoff", () => {
	it("needs an agent, and something to tell one that doesn't code", () => {
		expect(handoffProblem(offers, null, "")).toBe("pick")
		expect(handoffProblem(offers, "code/builder", "")).toBeNull()
		expect(handoffProblem(offers, "support/concierge", " ")).toBe("instructions")
		expect(handoffProblem(offers, "docs/x", "do it")).toBe("pick")
	})

	it("on a phone: picks a coding agent, a repository and a branch, and hands it over", () =>
		run(Effect.gen(function* () {
			const play = yield* Play.make(Handoff, props)
			yield* play.expect(Locator.text("Docs didn't answer just now.")).toExist()
			yield* play.fire(role("button", { name: "Hand to an agent" }), "press", press)
			yield* play.expect(role("alert", { name: "Pick an agent first." })).toExist()
			yield* play.fire(role("radio", { name: "Builder · Code" }), "press", press)
			yield* play.fire(role("radio", { name: "api" }), "press", press)
			yield* play.fire(Locator.testId("handoff-ENG-42-branch"), "input", { value: " fix-total " })
			yield* play.fire(role("button", { name: "Hand to Builder" }), "press", press)
			expect(play.root.emitted).toEqual([HandoffEvents.RequestedHand({ request: "hand:1", app: "code", agent: "builder", repository: "api", branch: "fix-total", base: "", instructions: "" })])
			play.root.setProps({ ...props, outcome: { _tag: "Refused", request: "hand:1", reason: "Code is busy." } })
			yield* play.expect(role("alert", { name: "Code is busy." })).toExist()
		})))

	it("on a phone: an agent that doesn't code asks only what to do", () =>
		run(Effect.gen(function* () {
			const play = yield* Play.make(Handoff, props)
			yield* play.fire(role("radio", { name: "Concierge · Support" }), "press", press)
			yield* play.expect(Locator.testId("handoff-ENG-42-branch")).toBeAbsent()
			yield* play.fire(role("button", { name: "Hand to Concierge" }), "press", press)
			yield* play.expect(Locator.text("Say what it should do.")).toExist()
			expect(play.root.emitted).toEqual([])
			yield* play.fire(Locator.testId("handoff-ENG-42-instructions"), "input", { value: "Tell the three customers it's fixed" })
			yield* play.fire(role("button", { name: "Hand to Concierge" }), "press", press)
			expect(play.root.emitted).toEqual([HandoffEvents.RequestedHand({ request: "hand:1", app: "support", agent: "concierge", repository: "", branch: "", base: "", instructions: "Tell the three customers it's fixed" })])
		})))
})
