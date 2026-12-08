import { describe, expect, it } from "vitest"
import { canvasState, copyShapes, pasteCanvas, undoCanvas, changeCanvas } from "../src/canvas/Editor.ts"
import { applyChanges, indexScene, resizeChanges, type Shape } from "../src/canvas/Scene.ts"
import { toComponent } from "../src/templates/design-tool/components/instances.ts"
import { planScreens } from "../src/templates/design-tool/services/DesignAgent.ts"
import { allComponents, colorTokens } from "../src/templates/design-tool/services/seed.ts"

const shape = (id: string, parent: string | null, x: number, y: number, w: number, h: number, more: Partial<Shape> = {}): Shape =>
	({ id, kind: "rect", name: id, parent, x, y, w, h, ...more })

describe("design agent", () => {
	const request = (prompt: string) => ({ prompt, x: 1000, y: 0, prefix: "g1", colors: colorTokens, components: allComponents })

	it("plans one phone frame per theme, side by side, from the prompt", () => {
		const plan = planScreens(request("Design a settings screen"))
		expect(plan.title).toBe("Settings")
		expect(plan.frames.map((f) => f.frame.name)).toEqual(["Settings / Light", "Settings / Dark", "Settings / Warm"])
		expect(plan.frames.map((f) => [f.frame.x, f.frame.w, f.frame.h])).toEqual([[1000, 390, 844], [1470, 390, 844], [1940, 390, 844]])
	})

	it("is deterministic and keeps every layer inside its frame", () => {
		const a = planScreens(request("A paywall with yearly and monthly plans"))
		expect(planScreens(request("A paywall with yearly and monthly plans"))).toEqual(a)
		for (const f of a.frames) {
			const ids = new Set([f.frame.id, ...f.layers.map((l) => l.id)])
			expect(ids.size).toBe(f.layers.length + 1)
			for (const l of f.layers) expect(ids.has(l.parent ?? "")).toBe(true)
		}
	})
})

describe("copy and paste", () => {
	const shapes = [shape("f", null, 0, 0, 100, 100, { kind: "frame" }), shape("r", "f", 10, 10, 20, 20)]

	it("pastes a copy with new ids on top of the original, and into the pasted frame next time", () => {
		const state = { ...canvasState(shapes), selection: ["f"] }
		const clip = copyShapes(shapes, ["f"])
		const once = pasteCanvas(state, clip, "p")
		const added = once.canvas.shapes.slice(shapes.length)
		expect(added).toHaveLength(2)
		expect(added.every((s) => !["f", "r"].includes(s.id))).toBe(true)
		const root = added.find((s) => s.parent === null)!
		expect([root.x, root.y]).toEqual([0, 0])
		expect(added.find((s) => s.parent === root.id)).toBeDefined()
		expect(once.canvas.selection).toEqual([root.id])
		// the copy is selected, and a frame: the next paste goes into it
		const twice = pasteCanvas(once.canvas, once.clipboard, "p")
		expect(twice.canvas.shapes.filter((s) => s.parent === null).map((s) => s.id)).toEqual(["f", root.id])
		expect(twice.canvas.shapes.filter((s) => s.parent === root.id)).toHaveLength(2)
		expect(undoCanvas(twice.canvas).shapes).toHaveLength(4)
	})
})

describe("constraints", () => {
	const frame = shape("f", null, 0, 0, 400, 800, { kind: "frame" })
	const resize = (child: Shape) => {
		const scene = [frame, child]
		const out = applyChanges(scene, [resizeChanges(scene, ["f"], frame, { x: 0, y: 0, w: 300, h: 600 })])
		return indexScene(out).byId.get(child.id)!
	}

	it("keep layers to the left and top by default, so a screen's contents don't stretch", () => {
		expect(resize(shape("a", "f", 20, 40, 100, 50))).toMatchObject({ x: 20, y: 40, w: 100, h: 50 })
	})

	it("pin to the end, stretch with both, or scale", () => {
		expect(resize(shape("b", "f", 20, 700, 360, 60, { constraints: { x: "both", y: "end" } }))).toMatchObject({ x: 20, w: 260, y: 500, h: 60 })
		expect(resize(shape("c", "f", 100, 200, 200, 400, { constraints: { x: "scale", y: "center" } }))).toMatchObject({ x: 75, w: 150, y: 100, h: 400 })
	})
})

describe("create component", () => {
	it("turns a frame into a main component in place, keeping its layers", () => {
		const scene = [shape("f", null, 0, 0, 100, 100, { kind: "frame" }), shape("r", "f", 10, 10, 20, 20)]
		const { changes, id } = toComponent(scene, "f", "c1")
		const out = applyChanges(scene, changes)
		const main = indexScene(out).byId.get(id)!
		expect(main.kind).toBe("component")
		expect(indexScene(out).children.get(id)?.map((s) => s.id)).toEqual(["r"])
	})

	it("wraps a loose layer in a new component, as one undo step", () => {
		const scene = [shape("r", null, 10, 10, 20, 20)]
		const { changes, id } = toComponent(scene, "r", "c1")
		const state = changeCanvas(canvasState(scene), changes)
		expect(indexScene(state.shapes).byId.get("r")?.parent).toBe(id)
		expect(undoCanvas(state).shapes).toEqual(scene)
	})
})
