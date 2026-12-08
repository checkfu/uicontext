import { Story } from "effect/ui/testing"
import { describe, expect, it } from "vitest"
import { defaultPolicy, describePolicy, failuresInARow, overBudget, policyProblem, retryWaits, shouldLook, shouldPause } from "../src/domain/RunPolicy.ts"
import { RunPolicy } from "../src/RunPolicy.ts"
import { RunPolicyEvents, RunPolicyMessage } from "../src/RunPolicy.core.ts"

// What an automation does on its own when runs fail: the rules every host shares, and the changes a
// person makes.

describe("run policy", () => {
	it("waits longer before each retry, and refuses what it can't keep", () => {
		expect(retryWaits(3)).toEqual([1, 5, 30])
		expect(retryWaits(9)).toHaveLength(3)
		expect(policyProblem({ ...defaultPolicy, retries: 4 })).toBe("Retry 0 to 3 times.")
		expect(policyProblem({ ...defaultPolicy, pauseAfter: 0 })).toBeDefined()
		expect(policyProblem({ ...defaultPolicy, budget: -2 })).toBeDefined()
		expect(policyProblem(defaultPolicy)).toBeUndefined()
	})

	it("turns off after enough failures in a row, newest first, and only then", () => {
		expect(failuresInARow(["failed", "failed", "succeeded", "failed"])).toBe(2)
		expect(shouldPause({ ...defaultPolicy, pauseAfter: 3 }, ["failed", "failed", "succeeded"])).toBe(false)
		expect(shouldPause({ ...defaultPolicy, pauseAfter: 3 }, ["failed", "failed", "failed"])).toBe(true)
		expect(shouldPause({ ...defaultPolicy, pauseAfter: null }, Array(50).fill("failed"))).toBe(false)
		expect(overBudget({ ...defaultPolicy, budget: 10 }, 11)).toBe(true)
		expect(describePolicy({ retries: 2, pauseAfter: 5, budget: 200, unit: "tasks" })).toBe("Retries twice · Off after 5 failures in a row · Stops at 200 tasks a run")
	})

	it("has the assistant look at one failure at a time, never the same one twice in a row", () => {
		const watching = { ...defaultPolicy, watch: true }
		expect(shouldLook(defaultPolicy, { waiting: false, last: null }, "boom")).toBe(false)
		expect(shouldLook(watching, { waiting: false, last: null }, "boom")).toBe(true)
		expect(shouldLook(watching, { waiting: true, last: null }, "boom")).toBe(false)
		expect(shouldLook(watching, { waiting: false, last: "boom" }, "boom")).toBe(false)
		expect(shouldLook(watching, { waiting: false, last: "boom" }, "timeout")).toBe(true)
	})

	it("turns proposing fixes on and off only where the policy has it", () => {
		const s = Story.start(RunPolicy, { label: "Runs", policy: { ...defaultPolicy, watch: false }, assistant: "Relay" })
		s.send(RunPolicyMessage.ToggledWatch({ on: true })).emitted(RunPolicyEvents.RequestedPolicy({ policy: { ...defaultPolicy, watch: true } }))
		const none = Story.start(RunPolicy, { label: "Runs", policy: defaultPolicy })
		none.send(RunPolicyMessage.ToggledWatch({ on: true }))
		expect(none.current.emitted).toEqual([])
	})

	it("asks for each real change, keeps a half-typed budget, and restores a bad one", () => {
		const s = Story.start(RunPolicy, { label: "Lead intake's runs", policy: defaultPolicy })
		s.send(RunPolicyMessage.PickedRetries({ retries: 3 })).emitted(RunPolicyEvents.RequestedPolicy({ policy: { ...defaultPolicy, retries: 3 } }))
		s.send(RunPolicyMessage.PickedPauseAfter({ after: 0 })).emitted(RunPolicyEvents.RequestedPolicy({ policy: { ...defaultPolicy, pauseAfter: null } }))
		// the same value, or one out of range, asks for nothing
		s.send(RunPolicyMessage.PickedRetries({ retries: 1 })).send(RunPolicyMessage.PickedRetries({ retries: 7 }))
		expect(s.current.emitted).toEqual([])
		s.send(RunPolicyMessage.ToggledBudget({ on: true })).emitted(RunPolicyEvents.RequestedPolicy({ policy: { ...defaultPolicy, budget: 100 } }))
		expect(s.model.budget).toBe("100")
		s.props({ label: "Lead intake's runs", policy: { ...defaultPolicy, budget: 100 } })
		s.send(RunPolicyMessage.TypedBudget({ text: "25" })).send(RunPolicyMessage.CommittedBudget()).emitted(RunPolicyEvents.RequestedPolicy({ policy: { ...defaultPolicy, budget: 25 } }))
		s.send(RunPolicyMessage.TypedBudget({ text: "-4" })).send(RunPolicyMessage.CommittedBudget())
		expect(s.model.budget).toBe("100")
	})

	it("turns back on only when the policy turned it off, and changes nothing read-only", () => {
		const s = Story.start(RunPolicy, { label: "Runs", policy: defaultPolicy, paused: null })
		s.send(RunPolicyMessage.ClickedTurnOn())
		expect(s.current.emitted).toEqual([])
		s.props({ label: "Runs", policy: defaultPolicy, paused: "Turned off after 5 failed runs in a row." })
		s.send(RunPolicyMessage.ClickedTurnOn()).emitted(RunPolicyEvents.RequestedTurnOn())
		const locked = Story.start(RunPolicy, { label: "Runs", policy: defaultPolicy, editable: false })
		locked.send(RunPolicyMessage.PickedRetries({ retries: 0 })).send(RunPolicyMessage.ToggledBudget({ on: true }))
		expect(locked.current.emitted).toEqual([])
	})
})
