import { Locator, Play } from "effect/ui/testing"
import { Effect } from "effect"
import { describe, expect, it } from "vitest"
import { DelegationEvents, type DelegationProps, type DelegationSession } from "../../src/Delegation.core.ts"
import { Delegation } from "../../src/native/Delegation.ts"
import { role, run } from "./native.ts"

// A record handed to an agent, on a phone: the browser's core (../../src/Delegation.core.ts), by touch.

const press = { x: 0, y: 0 }

const idle: DelegationProps = {
	id: "ENG-42",
	agent: { id: "scout", name: "Scout", kind: "agent" },
	session: null,
	can: ["delegate", "prompt", "stop"],
}

const session: DelegationSession = {
	id: "s1",
	status: "running",
	now: "Reading the checkout tests",
	plan: [
		{ id: "p1", label: "Reproduce the bug", status: "done" },
		{ id: "p2", label: "Fix the rounding", status: "in-progress" },
	],
	steps: [{ id: "t1", title: "Ran the checkout tests", status: "succeeded", duration: "4.1s" }],
}

describe("delegation on native", () => {
	it("hands the record over, then shows what the agent is doing, its plan and its steps", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Delegation, idle)
				yield* play.fire(role("button", { name: "Delegate to Scout" }), "press", press)
				expect(play.root.emitted).toEqual([DelegationEvents.RequestedDelegate({ request: "ENG-42:delegate:1" })])
				play.root.setProps({ ...idle, session, outcome: { _tag: "Accepted", request: "ENG-42:delegate:1" } })
				yield* play.expect(Locator.text("Reading the checkout tests")).toExist()
				yield* play.expect(Locator.text("Fix the rounding")).toExist()
				yield* play.expect(Locator.text("Ran the checkout tests")).toExist()
				yield* play.expect(role("button", { name: "Delegate to Scout" })).toBeAbsent()
				yield* play.expect(role("button", { name: "Stop" })).toExist()
			}),
		))

	it("sends a message, and offers a refused one back", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Delegation, { ...idle, session })
				yield* play.fire(Locator.testId("delegation-ENG-42-message"), "input", { value: "Keep the old API" })
				yield* play.fire(role("button", { name: "Send" }), "press", press)
				expect(play.root.emitted.at(-1)).toEqual(DelegationEvents.RequestedPrompt({ request: "ENG-42:prompt:1", body: "Keep the old API" }))
				play.root.setProps({ ...idle, session, outcome: { _tag: "Refused", request: "ENG-42:prompt:1", reason: "The session ended." } })
				yield* play.expect(role("alert", { name: "The session ended." })).toExist()
				yield* play.fire(role("button", { name: "Edit and resend" }), "press", press)
				yield* play.expect(role("alert", { name: "The session ended." })).toBeAbsent()
			}),
		))

	it("stops, holding the button while it travels, and shows the answer when it ends", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Delegation, { ...idle, session })
				yield* play.fire(role("button", { name: "Stop" }), "press", press)
				// held while the stop travels
				yield* play.expect(role("button", { name: "Stopping…" })).toExist()
				expect(play.root.emitted).toEqual([DelegationEvents.RequestedStop({ request: "ENG-42:stop:1" })])
				play.root.setProps({ ...idle, session: { ...session, status: "succeeded", answer: "Fixed in #311." } })
				yield* play.expect(Locator.text("Fixed in #311.")).toExist()
				yield* play.expect(role("button", { name: "Delegate again" })).toExist()
				const failed = yield* Play.make(Delegation, { ...idle, session: { ...session, status: "failed", answer: "The tests wouldn't start." } })
				yield* failed.expect(role("alert", { name: "The tests wouldn't start." })).toExist()
			}),
		))
})
