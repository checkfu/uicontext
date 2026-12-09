import { Effect, Layer } from "effect"
import { describe, expect, it } from "vitest"
import { connectionsOf, knownLinks, MAP_ITEM_W, neighbourhood, placeMap, type MapColumn, type MapLink } from "../src/domain/WorkspaceMap.ts"
import { WorkflowRoute } from "../src/templates/automation-builder/routes.ts"
import { Workflows } from "../src/templates/automation-builder/services/Workflows.ts"
import { mapTarget } from "../src/templates/automation-builder/workspaceMap.ts"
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
		}).pipe(Effect.provide(Workflows.sample.pipe(Layer.provide(Layer.succeed(SampleLatency, 0)))), Effect.runPromise))

	it("opens each part where it lives", () => {
		expect(WorkflowRoute.print(WorkflowRoute.Map())).toBe("/map")
		expect(mapTarget("workflow:a:b")).toEqual({ _tag: "Workflow", id: "a:b" })
		expect(mapTarget("form:event")._tag).toBe("Triggers")
		expect(mapTarget("sheet:events")._tag).toBe("Connections")
	})
})
