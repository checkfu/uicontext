import { describe, expect, it } from "vitest"
import { applyChanges, indexScene, type Shape } from "../src/canvas/Scene.ts"
import { flowChanges, flowSlot, flowStep } from "../src/canvas/FlowDrop.ts"
import { CanvasViewportMessage, type CanvasViewportModel, type CanvasViewportProps, idle, reduce } from "../src/canvas/Viewport.core.ts"

// a column of three cards, 40 tall with 10 between, inside 10 of padding
const list: Shape = { id: "list", kind: "frame", name: "List", parent: null, x: 0, y: 0, w: 120, h: 160, layout: { direction: "column", gap: 10, padding: [10, 10, 10, 10], alignX: "start", alignY: "start" } }
const card = (id: string, i: number): Shape => ({ id, kind: "rect", name: id, parent: "list", x: 10, y: 10 + i * 50, w: 100, h: 40 })
const shapes = [list, card("a", 0), card("b", 1), card("c", 2)]
const index = indexScene(shapes)
const order = (s: ReadonlyArray<Shape>) => s.filter((x) => x.parent === "list").map((x) => x.id)

describe("dragging inside an auto-layout frame", () => {
	it("finds the place in the order under the pointer, and the line that marks it", () => {
		expect(flowSlot(index, ["a"], { x: 50, y: 150 })).toEqual({ parent: "list", before: null, from: { x: 10, y: 155 }, to: { x: 110, y: 155 } })
		expect(flowSlot(index, ["c"], { x: 50, y: 20 })).toMatchObject({ before: "a", from: { y: 5 } })
		// outside the frame it's an ordinary move
		expect(flowSlot(index, ["a"], { x: 300, y: 20 })).toBeNull()
	})

	it("reorders on release, and changes nothing when the order stays", () => {
		expect(order(applyChanges(shapes, flowChanges(index, ["a"], flowSlot(index, ["a"], { x: 50, y: 150 })!)))).toEqual(["b", "c", "a"])
		expect(flowChanges(index, ["b"], flowSlot(index, ["b"], { x: 50, y: 70 })!)).toEqual([])
	})

	it("drags the first card past the last in the viewport", () => {
		const props: CanvasViewportProps = { label: "Page", shapes, selection: ["a"], tool: "select" }
		const model: CanvasViewportModel = {
			camera: { x: 0, y: 0, zoom: 1 }, size: { w: 800, h: 600 }, gesture: idle, hover: null, pointer: null, space: false, alt: false, scope: "list",
			editing: null, draft: "", holdDraft: false, revealed: null, pendingReveal: null, trail: [], nonce: "n", counter: 0,
		}
		const keys = { shift: false, alt: false, mod: false }
		const a = reduce(props, model, CanvasViewportMessage.PressedPointer({ x: 50, y: 30, button: 0, clicks: 1, target: "a", handle: null, label: false, ...keys }))
		const b = reduce(props, a.model, CanvasViewportMessage.MovedPointer({ x: 50, y: 150, target: "list", pressed: true, ...keys }))
		expect(b.model.gesture).toMatchObject({ _tag: "Moving", slot: { before: null }, guides: [] })
		const c = reduce(props, b.model, CanvasViewportMessage.ReleasedPointer({ x: 50, y: 150, target: "list", ...keys }))
		const changes = (c.events.find((e) => e._tag === "RequestedChange") as { changes: Parameters<typeof applyChanges>[1] }).changes
		expect(order(applyChanges(shapes, changes))).toEqual(["b", "c", "a"])
	})
})

describe("arrow keys inside an auto-layout frame", () => {
	it("move layers a place in the order along its direction, and do nothing across it", () => {
		expect(order(applyChanges(shapes, flowStep(index, ["a"], 0, 1)!))).toEqual(["b", "a", "c"])
		expect(order(applyChanges(shapes, flowStep(index, ["c"], 0, -10)!))).toEqual(["a", "c", "b"])
		expect(flowStep(index, ["a"], 0, -1)).toEqual([])
		expect(flowStep(index, ["a"], 1, 0)).toEqual([])
		// outside auto layout the arrow nudges
		expect(flowStep(index, ["list"], 0, 1)).toBeNull()
	})
})
