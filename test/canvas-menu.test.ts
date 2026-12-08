import { describe, expect, it } from "vitest"
import type { Shape } from "../src/canvas/Scene.ts"
import { CanvasViewportMessage, type CanvasViewportModel, type CanvasViewportProps, idle, reduce } from "../src/canvas/Viewport.core.ts"

const model: CanvasViewportModel = {
	camera: { x: 0, y: 0, zoom: 1 }, size: { w: 800, h: 600 }, gesture: idle, hover: null, pointer: null, space: false, alt: false, scope: null,
	editing: null, draft: "", holdDraft: false, revealed: null, pendingReveal: null, trail: [], nonce: "n", counter: 0,
}
const shapes: ReadonlyArray<Shape> = [
	{ id: "a", kind: "rect", name: "A", parent: null, x: 0, y: 0, w: 100, h: 100 },
	{ id: "b", kind: "rect", name: "B", parent: null, x: 200, y: 0, w: 100, h: 100 },
]
const props = (selection: ReadonlyArray<string>): CanvasViewportProps => ({ label: "Page", shapes, selection, tool: "select" })
const open = (selection: ReadonlyArray<string>, target: string | null) => reduce(props(selection), model, CanvasViewportMessage.OpenedMenu({ target, mod: false })).events

describe("the canvas's right-click menu", () => {
	it("selects the layer it opens on", () => {
		expect(open([], "a")).toEqual([{ _tag: "RequestedSelect", ids: ["a"] }])
		expect(open(["b"], "a")).toEqual([{ _tag: "RequestedSelect", ids: ["a"] }])
	})

	it("keeps a selection it opens inside, and clears it on the page", () => {
		expect(open(["a", "b"], "a")).toEqual([])
		expect(open(["a"], null)).toEqual([{ _tag: "RequestedSelect", ids: [] }])
		expect(open([], null)).toEqual([])
	})
})
