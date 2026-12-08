import { describe, expect, it } from "vitest"
import { applyChanges, indexScene, type Shape } from "../src/canvas/Scene.ts"
import { CanvasViewportMessage, type CanvasViewportModel, type CanvasViewportProps, idle, previewOf, reduce } from "../src/canvas/Viewport.core.ts"

const box: Shape = { id: "a", kind: "rect", name: "A", parent: null, x: 0, y: 0, w: 100, h: 100 }
const props: CanvasViewportProps = { label: "Page", shapes: [box], selection: ["a"], tool: "select" }
const model: CanvasViewportModel = {
	camera: { x: 0, y: 0, zoom: 1 }, size: { w: 800, h: 600 }, gesture: idle, hover: null, pointer: null, space: false, alt: false, scope: null,
	editing: null, draft: "", holdDraft: false, revealed: null, pendingReveal: null, trail: [], nonce: "n", counter: 0,
}
const keys = { shift: false, alt: false, mod: false }

/** Pulls the box's bottom-right handle out by 50, and lets go. */
const resize = () => {
	const a = reduce(props, model, CanvasViewportMessage.PressedPointer({ x: 100, y: 100, button: 0, clicks: 1, target: "a", handle: "se", label: false, ...keys }))
	const b = reduce(props, a.model, CanvasViewportMessage.MovedPointer({ x: 150, y: 150, target: "a", pressed: true, ...keys }))
	return reduce(props, b.model, CanvasViewportMessage.ReleasedPointer({ x: 150, y: 150, target: "a", ...keys }))
}

describe("a dropped resize", () => {
	it("stays on screen until the app's shapes change, then shows them", () => {
		const dropped = resize()
		expect(previewOf(props, indexScene(props.shapes), idle, dropped.model.dropped).get("a")).toMatchObject({ w: 150, h: 150 })
		// the app takes it: its own shapes show
		const saved = applyChanges(props.shapes, (dropped.events[0] as { changes: Parameters<typeof applyChanges>[1] }).changes)
		expect(previewOf({ ...props, shapes: saved }, indexScene(saved), idle, dropped.model.dropped).size).toBe(0)
	})

	it("is let go of after a while, as when the save is refused, and on the next press", () => {
		const dropped = resize().model
		expect(reduce(props, dropped, CanvasViewportMessage.LetGoOfDrop()).model.dropped).toBeNull()
		expect(reduce(props, dropped, CanvasViewportMessage.PressedPointer({ x: 400, y: 400, button: 0, clicks: 1, target: null, handle: null, label: false, ...keys })).model.dropped).toBeNull()
	})
})
