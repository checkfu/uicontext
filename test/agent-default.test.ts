import { describe, expect, it } from "vitest"
import { choiceProblem, choiceWords, type DefaultAgent, defaultOf, effortsOf, hasFast, startingChoice, tuned, withDefault } from "../src/domain/AgentDefault.ts"

// Where a new agent session starts: the person's default, else the repository's, else the first model;
// a model's own effort levels and fast mode bound every choice.

const list = [
	{ id: "small", efforts: ["low", "medium", "high"] as const, fast: true },
	{ id: "deep", efforts: ["low", "medium", "high", "xhigh", "max"] as const },
	{ id: "plain" },
]
const agents = ["studio", "terminal"]
const repoDefault: DefaultAgent = { scope: "repo", repo: "api", harness: "terminal", model: "deep", effort: "high", fast: false }
const mine: DefaultAgent = { scope: "person", harness: "studio", model: "small", effort: "low", fast: true }

describe("agent defaults", () => {
	it("offers Default and then only the efforts a model takes, and fast mode only where it has one", () => {
		expect(effortsOf(list, "small")).toEqual(["default", "low", "medium", "high"])
		expect(effortsOf(list, "deep")).toEqual(["default", "low", "medium", "high", "xhigh", "max"])
		expect(effortsOf(list, "plain")).toEqual(["default"])
		expect([hasFast(list, "small"), hasFast(list, "deep"), hasFast(list, "gone")]).toEqual([true, false, false])
	})

	it("drops an effort or fast mode the new model doesn't take", () => {
		expect(tuned(list, "small", "max", true)).toEqual({ effort: "default", fast: true })
		expect(tuned(list, "deep", "max", true)).toEqual({ effort: "max", fast: false })
	})

	it("starts on yours, else the repository's, else the first model, skipping one no longer offered", () => {
		expect(startingChoice([repoDefault, mine], list, agents, "api")).toMatchObject({ model: "small", effort: "low", fast: true, from: "person" })
		expect(startingChoice([repoDefault], list, agents, "api")).toMatchObject({ harness: "terminal", model: "deep", effort: "high", from: "repo" })
		expect(startingChoice([repoDefault], list, agents, "web")).toEqual({ harness: "studio", model: "small", effort: "default", fast: false, from: "first" })
		expect(startingChoice([{ ...mine, model: "retired" }, repoDefault], list, agents, "api").from).toBe("repo")
		expect(startingChoice([{ ...repoDefault, harness: "gone" }], list, agents, "api").from).toBe("first")
	})

	it("sets, replaces and clears one default, leaving the others", () => {
		const once = withDefault([repoDefault], "person", undefined, { harness: "studio", model: "deep", effort: "max", fast: false })
		expect(defaultOf(once, "person")?.effort).toBe("max")
		const again = withDefault(once, "person", undefined, { harness: "studio", model: "small", effort: "low", fast: true })
		expect(again.filter((d) => d.scope === "person")).toHaveLength(1)
		expect(withDefault(again, "repo", "api", null)).toEqual([expect.objectContaining({ scope: "person", model: "small" })])
	})

	it("says why a choice can't be a default, and words one", () => {
		expect(choiceProblem(list, agents, { harness: "studio", model: "small", effort: "max", fast: false })).toBe("This model doesn't take max effort.")
		expect(choiceProblem(list, agents, { harness: "studio", model: "deep", effort: "high", fast: true })).toBe("This model has no fast mode.")
		expect(choiceProblem(list, agents, { harness: "robot", model: "deep", effort: "high", fast: false })).toBe("That agent isn't offered any more.")
		expect(choiceProblem(list, agents, { harness: "studio", model: "deep", effort: "xhigh", fast: false })).toBeNull()
		expect(choiceWords({ harness: "terminal", model: "deep", effort: "xhigh", fast: false }, { model: (id) => id.toUpperCase(), harness: () => "Terminal agent" })).toBe("Terminal agent · DEEP · Extra high effort")
		expect(choiceWords({ harness: "studio", model: "small", effort: "default", fast: true }, { model: () => "Small" })).toBe("Small · Fast")
	})
})
