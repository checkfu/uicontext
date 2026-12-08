import { describe, expect, it } from "vitest"
import { fieldChanges, fieldValue, fillChanges } from "../src/canvas/Properties.ts"
import { applyChanges, indexScene, type Shape } from "../src/canvas/Scene.ts"

const shapes: ReadonlyArray<Shape> = [
	{ id: "f", kind: "frame", name: "Frame", parent: null, x: 100, y: 100, w: 200, h: 200 },
	{ id: "g", kind: "frame", name: "Row", parent: null, x: 400, y: 0, w: 200, h: 100, layout: { direction: "row", gap: 8, padding: [0, 0, 0, 0], alignX: "start", alignY: "start" } },
	{ id: "r", kind: "rect", name: "Card", parent: "f", x: 120, y: 130, w: 50, h: 40, fills: [{ id: "p", color: "#FFFFFF" }] },
	{ id: "t", kind: "text", name: "Label", parent: null, x: 0, y: 0, w: 80, h: 20, text: "Hi" },
]
const index = indexScene(shapes)
const after = (changes: ReturnType<typeof fieldChanges>) => indexScene(applyChanges(shapes, changes))

describe("properties", () => {
	it("reads X and Y from the parent's corner, opacity in percent, and nothing where a field doesn't apply", () => {
		const r = index.byId.get("r")!, t = index.byId.get("t")!
		expect(fieldValue(index, r, "x")).toBe(20)
		expect(fieldValue(index, r, "opacity")).toBe(100)
		expect(fieldValue(index, r, "radius")).toBe(0)
		expect(fieldValue(index, t, "radius")).toBe(null)
		expect(fieldValue(index, r, "gap")).toBe(null)
		expect(fieldValue(index, index.byId.get("g")!, "gap")).toBe(8)
		expect(fieldValue(index, r, "padTop")).toBe(null)
		expect(fieldValue(index, index.byId.get("g")!, "padRight")).toBe(0)
	})

	it("writes them back: X from the parent, size, opacity, gap, padding and fill", () => {
		expect(after(fieldChanges(shapes, ["r"], "x", () => 40)).byId.get("r")!.x).toBe(140)
		const grown = after(fieldChanges(shapes, ["f"], "w", () => 400))
		expect([grown.byId.get("f")!.w, grown.byId.get("r")!.w]).toEqual([400, 50])
		expect(after(fieldChanges(shapes, ["r"], "opacity", () => 50)).byId.get("r")!.opacity).toBe(0.5)
		expect(after(fieldChanges(shapes, ["g"], "gap", (g) => g + 4)).byId.get("g")!.layout!.gap).toBe(12)
		expect(after(fieldChanges(shapes, ["g"], "padLeft", () => 16)).byId.get("g")!.layout!.padding).toEqual([0, 0, 0, 16])
		expect(fieldChanges(shapes, ["r"], "padTop", () => 16)).toEqual([])
		expect(after(fillChanges(shapes, ["r", "t"], "#5B5BD6")).byId.get("t")!.fills).toEqual([{ id: "t-fill", color: "#5B5BD6" }])
		expect(after(fillChanges(shapes, ["r"], "#5B5BD6")).byId.get("r")!.fills).toEqual([{ id: "p", color: "#5B5BD6" }])
	})
})
