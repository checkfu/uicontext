import { Locator, Play } from "effect/ui/testing"
import { Effect, Layer } from "effect"
import { describe, expect, it } from "vitest"
import { connectedToolId, DEFAULT_TURNS, MAX_PICKED, MAX_TURNS, planAgentTools, toolChoice, toolSettingsOf, turnsOf, turnsProblem } from "../src/domain/AgentTools.ts"
import { StepPanelEvents, type StepPanelProps } from "../src/StepPanel.core.ts"
import { StepPanel } from "../src/native/StepPanel.ts"
import { connectedTools, pickTools } from "../src/templates/automation-builder/agentTools.ts"
import { Workflows } from "../src/templates/automation-builder/services/Workflows.ts"
import { seedConnections } from "../src/templates/automation-builder/services/seed.ts"
import { setupOf } from "../src/templates/automation-builder/stepSetup.ts"
import { SampleLatency } from "../src/templates/shared/sample.ts"
import { role, run as native } from "./hosts/native.ts"

// An agent step's tools: the ones named on the step, or every tool of the member's connected apps,
// or the few a model picks from those. Tools that change something always ask first.

const run = <A, E>(effect: Effect.Effect<A, E, Workflows>) =>
	Effect.runPromise(effect.pipe(Effect.provide(Workflows.sample.pipe(Layer.provide(Layer.succeed(SampleLatency, 0))))))

const tools = connectedTools(seedConnections)
const find = connectedToolId("crm-sales", "find-contact")
const post = connectedToolId("chat-northwind", "send-channel")

describe("agent step tools", () => {
	it("offers each connection's actions and searches; an expired one's can't be used", () => {
		expect(tools.find((t) => t.id === find)).toMatchObject({ label: "Pipeline CRM: Find contact", effect: false })
		expect(tools.find((t) => t.id === post)?.effect).toBe(true)
		expect(tools.filter((t) => t.connection === "mail-tariq").every((t) => t.unavailable === "Sign in again")).toBe(true)
		expect(toolChoice(tools.find((t) => t.id === post)!).description).toBe("Northwind workspace · Changes things, so it asks first")
	})

	it("gives named tools that still exist, every tool when it detects, and only picked ones when it picks", () => {
		const named = planAgentTools(toolSettingsOf({ tools: `${find},${post},connected:gone:x` }), tools)
		expect(named).toEqual({ allowed: [find, post], asks: [post] })
		const every = planAgentTools(toolSettingsOf({ detect: "true" }), tools)
		expect(every.allowed.length).toBe(tools.filter((t) => t.unavailable === undefined).length)
		const picked = planAgentTools(toolSettingsOf({ detect: "true", pick: "true" }), tools, [find, "connected:made:up"])
		expect(picked).toEqual({ allowed: [find], asks: [] })
		expect(planAgentTools(toolSettingsOf({ detect: "true", pick: "true" }), tools, tools.map((t) => t.id)).allowed).toHaveLength(MAX_PICKED)
		expect(pickTools("Find the contact in the CRM", tools).ids).toEqual([find])
		// a tool that only reads asks when it's listed under Ask before
		expect(planAgentTools(toolSettingsOf({ tools: `${find},${post}`, approve: find }), tools).asks).toEqual([find, post])
	})

	it("takes 1 to 12 turns, 6 when the step doesn't say", () => {
		expect([turnsOf(""), turnsOf("3"), turnsOf("40"), turnsOf("2.5")]).toEqual([DEFAULT_TURNS, 3, DEFAULT_TURNS, DEFAULT_TURNS])
		expect(turnsProblem("0")).toBe(`Use a whole number from 1 to ${MAX_TURNS}.`)
		expect(turnsProblem("12")).toBeUndefined()
	})

	it("lists the tools as checkboxes until it uses every connected app, and tests with the ones it picks", () =>
		run(Effect.gen(function* () {
			const workflows = yield* Workflows
			const summary = yield* workflows.get("support-summary")
			const triage = summary.steps.find((s) => s.id === "triage")!
			const setup = (fields: Record<string, string>) =>
				setupOf({ ...triage, fields: { ...triage.fields, ...fields } }, summary.steps, new Map(), seedConnections, { testing: [], recent: [], connecting: null }, summary.id).fields ?? []
			expect(setup({}).find((f) => f.id === "tools")).toMatchObject({ kind: "choices" })
			expect(setup({}).find((f) => f.id === "tools")?.options?.some((o) => o.value === find)).toBe(true)
			expect(setup({ detect: "true" }).map((f) => f.id)).toEqual(expect.arrayContaining(["detect", "pick"]))
			expect(setup({ detect: "true" }).some((f) => f.id === "tools")).toBe(false)
			// Ask before offers only the chosen tools that read, and hides with none
			expect(setup({ tools: post }).some((f) => f.id === "approve")).toBe(false)
			expect(setup({ tools: `${find},${post}` }).find((f) => f.id === "approve")?.options?.map((o) => o.value)).toEqual([find])
			expect(setup({ maxTurns: "20" }).find((f) => f.id === "maxTurns")?.error).toBe("Use a whole number from 1 to 12.")
			yield* workflows.saveSteps(summary.id, summary.steps.map((s) => (s.id === "triage" ? { ...s, fields: { ...s.fields, detect: "true", pick: "true", task: "Find the contact in the CRM, then post to the team chat channel" } } : s)))
			const tested = yield* workflows.testStep(summary.id, "triage", "2026-11-30T14:00:00Z")
			expect(tested.output["tools"]).toContain("Pipeline CRM: Find contact")
			expect(tested.output["tools"]).toContain("Team Chat: Send channel message (asks first)")
			expect(tested.output["turns"]).toBe(String(tested.output["tools"]!.split(", ").length + 1))
		})))

	it("ticks a tool on a phone", () =>
		native(Effect.gen(function* () {
			const props: StepPanelProps = {
				id: "agent", title: "2. Hand off to an agent", can: ["change"],
				app: { value: "ai", options: [{ value: "ai", label: "AI" }] }, event: { value: "agent", options: [{ value: "agent", label: "Agent" }] },
				fields: [{ id: "tools", label: "Tools it may use", kind: "choices", value: find, options: tools.slice(0, 6).map(toolChoice) }],
			}
			const play = yield* Play.make(StepPanel, props)
			yield* play.expect(Locator.text("Tools it may use")).toHaveCount(1)
			yield* play.fire(role("checkbox", { name: /^Pipeline CRM: Create contact/u }), "press", { x: 0, y: 0 })
			expect(play.root.emitted.at(-1)).toEqual(StepPanelEvents.RequestedField({ id: "agent", field: "tools", value: `${connectedToolId("crm-sales", "create-contact")},${find}` }))
		})))
})
