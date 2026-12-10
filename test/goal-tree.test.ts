import { describe, expect, it } from "vitest"
import { childGoals, type Goal, goalHealth, goalProgress, goalRecords, goalTree, type Health, parentProblem, worstHealth } from "../src/domain/Goals.ts"

// a city library's goals: two under "reach", one on its own
const goals: ReadonlyArray<Goal> = [
	{ id: "van", name: "Book van", parent: "reach", records: ["route", "van"] },
	{ id: "reach", name: "Reach every neighborhood", parent: null, records: ["signs"] },
	{ id: "hours", name: "Evening hours", parent: "reach", records: ["staff", "route"] },
	{ id: "read", name: "Summer reading", records: ["schools"] },
]
const health: Readonly<Record<string, Health>> = { route: "onTrack", van: "atRisk", staff: "onTrack", schools: "offTrack" }

describe("goals", () => {
	it("lists each goal under its parent, with its depth, and each once even in a loop", () => {
		expect(goalTree(goals).map(({ goal, depth }) => `${goal.id}:${depth}`)).toEqual(["reach:0", "van:1", "hours:1", "read:0"])
		const loop: ReadonlyArray<Goal> = [{ id: "a", name: "A", parent: "b", records: [] }, { id: "b", name: "B", parent: "a", records: [] }]
		expect(goalTree(loop).map(({ goal }) => goal.id)).toEqual(["a", "b"])
		expect(childGoals("reach", goals).map((g) => g.id)).toEqual(["van", "hours"])
	})

	it("rolls a parent's records up from the goals under it, each once", () => {
		expect(goalRecords(goals[1]!, goals)).toEqual(["signs", "route", "van", "staff"])
		expect(goalRecords(goals[1]!)).toEqual(["signs"])
	})

	it("takes the worst health, and counts records that haven't reported", () => {
		expect(goalHealth(goals[1]!, (r) => health[r], goals)).toEqual({ health: "atRisk", onTrack: 2, atRisk: 1, offTrack: 0, quiet: 1, records: ["signs", "route", "van", "staff"] })
		expect(goalHealth(goals[3]!, (r) => health[r]).health).toBe("offTrack")
		expect(goalHealth({ id: "x", records: ["signs"] }, () => undefined).health).toBeUndefined()
		expect(worstHealth([])).toBeUndefined()
	})

	it("adds up progress across the records", () => {
		const sizes: Readonly<Record<string, { done: number; total: number }>> = { route: { done: 3, total: 4 }, van: { done: 1, total: 4 } }
		expect(goalProgress(goals[0]!, (r) => sizes[r])).toEqual({ done: 4, total: 8, share: 0.5 })
		expect(goalProgress(goals[3]!, (r) => sizes[r]).share).toBe(0)
	})

	it("says why a goal can't move under another", () => {
		expect(parentProblem(goals, "reach", "van")).toBe("loop")
		expect(parentProblem(goals, "reach", "reach")).toBe("loop")
		expect(parentProblem(goals, "van", "gone")).toBe("missing")
		expect(parentProblem(goals, "read", "reach")).toBeNull()
		expect(parentProblem(goals, "van", null)).toBeNull()
	})
})
