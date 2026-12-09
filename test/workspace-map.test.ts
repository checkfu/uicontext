import { Effect, Layer } from "effect"
import { describe, expect, it } from "vitest"
import { connectionsOf, knownLinks, MAP_ITEM_W, neighbourhood, placeMap, type MapColumn, type MapLink } from "../src/domain/WorkspaceMap.ts"
import { WorkflowRoute } from "../src/templates/automation-builder/routes.ts"
import { Workflows } from "../src/templates/automation-builder/services/Workflows.ts"
import { mapRoute, mapTarget, workspaceMap } from "../src/templates/automation-builder/workspaceMap.ts"
import { connectedToolId } from "../src/domain/AgentTools.ts"
import { setupOf } from "../src/templates/automation-builder/stepSetup.ts"
import { emptyStep } from "../src/templates/automation-builder/domain/Workflow.ts"
import { seedConnections, seedWorkflows } from "../src/templates/automation-builder/services/seed.ts"
import { SampleLatency } from "../src/templates/shared/sample.ts"

// The workspace map: parts in columns, lines read from what runs, and what each part connects to.

const columns: ReadonlyArray<MapColumn> = [
	{ label: "Forms", items: [{ id: "f:b", kind: "form", label: "B form" }, { id: "f:a", kind: "form", label: "A form" }] },
	{ label: "Flows", items: [{ id: "w:1", kind: "flow", label: "First" }, { id: "w:2", kind: "flow", label: "Second" }] },
	{ label: "Apps", items: [{ id: "a:crm", kind: "app", label: "CRM" }] },
]
const links: ReadonlyArray<MapLink> = [
	{ from: "f:a", to: "w:2", label: "starts", passive: "started by" },
	{ from: "f:b", to: "w:1", label: "starts", passive: "started by" },
	{ from: "w:2", to: "a:crm", label: "writes" },
	{ from: "a:crm", to: "w:2", label: "starts", passive: "started by" },
	{ from: "w:2", to: "a:crm", label: "writes" },
	{ from: "w:2", to: "gone", label: "writes" },
]

describe("workspace map", () => {
	it("keeps each line once, between parts on the map", () => {
		expect(knownLinks(columns, links)).toHaveLength(4)
	})

	it("sorts side columns by their neighbours, and sets lines between the same pair apart", () => {
		const map = placeMap(columns, links)
		const forms = map.items.filter((i) => i.column === 0).map((i) => i.id)
		expect(forms).toEqual(["f:b", "f:a"])
		expect(map.items.find((i) => i.id === "a:crm")?.x).toBe(2 * (MAP_ITEM_W + 128))
		const both = map.links.filter((l) => (l.from === "w:2" && l.to === "a:crm") || (l.from === "a:crm" && l.to === "w:2"))
		expect(new Set(both.map((l) => l.labelY)).size).toBe(2)
	})

	it("says what a part connects to, both ways", () => {
		expect(connectionsOf(columns, links, "w:2").map((c) => c.text)).toEqual(["Started by A form", "Writes CRM", "Started by CRM"])
		expect(connectionsOf(columns, [{ from: "w:1", to: "a:crm", label: "reads" }], "a:crm").map((c) => c.text)).toEqual(["First reads it"])
		expect([...neighbourhood(links, "w:1")]).toEqual(["w:1", "f:b"])
	})

	it("reads the workflow builder's map from its steps, skipping turned-off ones", () =>
		Effect.gen(function* () {
			const { columns, links } = yield* (yield* Workflows).map
			const [forms, flows, outer] = columns
			expect(forms?.items.map((i) => i.label)).toContain("Event sign-up")
			expect(flows?.items.find((i) => i.id === "workflow:lead-intake")).toMatchObject({ muted: true })
			expect(outer?.items.find((i) => i.id === "sheet:events")).toMatchObject({ kind: "sheet" })
			expect(links).toContainEqual({ from: "form:event", to: "workflow:event-signups", label: "starts", passive: "started by" })
			expect(links).toContainEqual({ from: "workflow:event-signups", to: "sheet:events", label: "writes", passive: "written by" })
			// lead intake's sheet step is turned off: no line to Sheets from it
			expect(links.some((l) => l.from === "workflow:lead-intake" && l.to.startsWith("sheet"))).toBe(false)
			expect(links.some((l) => l.from === "app:crm" && l.label === "starts")).toBe(true)
			// the support summary's agent reads the knowledge files
			expect(outer?.items.find((i) => i.id === "knowledge:files")).toMatchObject({ kind: "knowledge", label: "Knowledge files" })
			expect(links).toContainEqual({ from: "workflow:support-summary", to: "knowledge:files", label: "reads", passive: "read by" })
			// escalating calls the on-call workflow: a line between the two
			expect(links).toContainEqual({ from: "workflow:urgent-tickets", to: "workflow:on-call", label: "calls", passive: "called by" })
		}).pipe(Effect.provide(Workflows.sample.pipe(Layer.provide(Layer.succeed(SampleLatency, 0)))), Effect.runPromise))

	it("opens each part where it lives", () => {
		expect(WorkflowRoute.print(WorkflowRoute.Map())).toBe("/map")
		expect(mapTarget("workflow:a:b")).toEqual({ _tag: "Workflow", id: "a:b" })
		expect(mapTarget("form:event")._tag).toBe("Triggers")
		expect(mapTarget("sheet:events")._tag).toBe("Connections")
		expect(WorkflowRoute.print(mapRoute("knowledge:files"))).toBe("/knowledge")
	})

	it("offers a Call a workflow step only the workflows that start when called, never itself", () => {
		const call = { ...emptyStep("c", "action"), app: "subflow", event: "call", fields: {} }
		const workflows = [{ id: "on-call", title: "Page the on-call", callable: true }, { id: "w", title: "This one", callable: true }, { id: "x", title: "Other" }]
		const field = setupOf(call, [call], new Map(), [], { testing: [], recent: [], connecting: null, workflows }, "w").fields?.find((f) => f.id === "workflow")
		expect(field?.options?.map((o) => o.value)).toEqual(["on-call"])
	})

	it("draws a line from an agent step to each app its tools use", () => {
		const agent = { ...emptyStep("a", "action"), app: "ai", event: "agent", fields: { task: "x", tools: `${connectedToolId("crm-sales", "find-contact")},${connectedToolId("crm-sales", "create-contact")},${connectedToolId("chat-northwind", "send-channel")}` } }
		const flow = { ...seedWorkflows[0]!, id: "w", steps: [agent] }
		const { links } = workspaceMap([flow], seedConnections)
		expect(links).toEqual([
			{ from: "workflow:w", to: "app:crm", label: "uses", passive: "used by" },
			{ from: "workflow:w", to: "app:chat", label: "uses", passive: "used by" },
		])
	})
})
