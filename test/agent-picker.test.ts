import { describe, expect, it } from "vitest"
import { agentPicked, agentPickerEntries, agentPickerLabel, type AgentPickerModel } from "../src/AgentPicker.core.ts"
import { agentPickerLabels } from "../src/locale/en/agentPicker.ts"

// The Agent Picker's menu offers only what the model takes, and a pick keeps the choice to it.

const models: ReadonlyArray<AgentPickerModel> = [
	{ id: "quick", name: "Quick", efforts: ["low", "medium", "high"], fast: true },
	{ id: "deep", name: "Deep", efforts: ["low", "medium", "high", "xhigh", "max"] },
	{ id: "plain", name: "Plain" },
]
const agents = [{ id: "studio", name: "Studio agent" }, { id: "terminal", name: "Terminal agent" }]
const say = (key: keyof typeof agentPickerLabels, vars?: Readonly<Record<string, string>>): string =>
	Object.entries(vars ?? {}).reduce<string>((text, [k, v]) => text.replace(`{${k}}`, v), agentPickerLabels[key])
const choice = { harness: "studio", model: "quick", effort: "high", fast: true } as const

describe("agent picker", () => {
	it("reads the choice on its button", () => {
		expect(agentPickerLabel(models, choice, say)).toBe("Quick · High effort · Fast")
		expect(agentPickerLabel(models, { ...choice, model: "plain", effort: "default", fast: false }, say)).toBe("Plain")
		expect(agentPickerLabel(models, { ...choice, model: "gone" }, say)).toBe("gone · High effort")
		expect(agentPickerLabel(models, choice, say, true)).toBe("Quick · High · Fast")
	})

	it("lists the agent only when there's a choice, the model's efforts, and fast mode only where it has one", () => {
		const groups = (entries: ReturnType<typeof agentPickerEntries>) => entries.flatMap((e) => (e._tag === "Radio" ? [`${e.group}:${e.options.map((o) => o.value).join(",")}`] : e._tag === "Checkbox" ? [e.value] : []))
		expect(groups(agentPickerEntries({ models, agents, value: choice }, say))).toEqual(["agent:studio,terminal", "model:quick,deep,plain", "effort:default,low,medium,high", "fast"])
		expect(groups(agentPickerEntries({ models, agents: agents.slice(0, 1), value: { ...choice, model: "deep" } }, say))).toEqual(["model:quick,deep,plain", "effort:default,low,medium,high,xhigh,max"])
		expect(groups(agentPickerEntries({ models, value: { ...choice, model: "plain" } }, say))).toEqual(["model:quick,deep,plain"])
	})

	it("keeps a pick to what the new model takes, and ignores one that changes nothing", () => {
		expect(agentPicked(models, choice, { group: "model", value: "deep" })).toEqual({ harness: "studio", model: "deep", effort: "high", fast: false })
		expect(agentPicked(models, { ...choice, model: "deep", effort: "max", fast: false }, { group: "model", value: "quick" })).toEqual({ harness: "studio", model: "quick", effort: "default", fast: false })
		expect(agentPicked(models, choice, { group: "effort", value: "max" })).toBeNull()
		expect(agentPicked(models, choice, { fast: false })).toEqual({ ...choice, fast: false })
		expect(agentPicked(models, choice, { group: "agent", value: "terminal" })?.harness).toBe("terminal")
		expect(agentPicked(models, choice, { group: "model", value: "quick" })).toBeNull()
	})
})
