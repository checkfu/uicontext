import { describe, expect, it } from "vitest"
import type { Shape } from "../src/canvas/Scene.ts"
import { labelSize, type Measure, measureLabelAt } from "../src/canvas/Snap.ts"
import { CanvasViewportMessage, type CanvasViewportModel, type CanvasViewportProps, idle, reduce } from "../src/canvas/Viewport.core.ts"

const box: Shape = { id: "a", kind: "rect", name: "A", parent: null, x: 0, y: 0, w: 400, h: 300 }
const props: CanvasViewportProps = { label: "Page", shapes: [box], selection: [], tool: "select" }
const start: CanvasViewportModel = {
	camera: { x: 0, y: 0, zoom: 1 }, size: { w: 0, h: 0 }, gesture: idle, hover: null, pointer: null, space: false, alt: false, scope: null,
	editing: null, draft: "", holdDraft: false, revealed: null, pendingReveal: null, trail: [], nonce: "n", counter: 0,
}
const keys = { shift: false, alt: false, mod: false }

describe("a canvas settling into its size", () => {
	it("keeps fitting the page until it's touched, then stays put when a bar takes room", () => {
		const fitted = reduce(props, start, CanvasViewportMessage.MeasuredViewport({ w: 390, h: 600 })).model
		const settled = reduce(props, fitted, CanvasViewportMessage.MeasuredViewport({ w: 390, h: 640 })).model
		expect(settled.camera).not.toEqual(fitted.camera)
		// a tap selects a layer; the selection bar that shows must not move the page
		const pressed = reduce(props, settled, CanvasViewportMessage.PressedPointer({ x: 100, y: 100, button: 0, clicks: 1, target: "a", handle: null, label: false, ...keys })).model
		const released = reduce(props, pressed, CanvasViewportMessage.ReleasedPointer({ x: 100, y: 100, target: "a", ...keys })).model
		const shrunk = reduce(props, released, CanvasViewportMessage.MeasuredViewport({ w: 390, h: 580 }))
		expect(shrunk.model.camera).toEqual(released.camera)
		expect(shrunk.events).toEqual([])
	})
})

describe("a distance's label", () => {
	// a 100 × 40 selection with its size pill 8px under it, and a 12px gap below it
	const pill = { x: 120, y: 148, w: 70, h: 16 }
	const short: Measure = { axis: "y", from: 140, to: 152, at: 155, size: 12 }

	it("sits on its line when it's clear of the size pill", () => {
		expect(measureLabelAt(short, { x: 155, y: 300 }, labelSize("12"), pill)).toEqual({ x: 155, y: 300 })
		expect(measureLabelAt(short, { x: 155, y: 146 }, labelSize("12"), null)).toEqual({ x: 155, y: 146 })
	})

	it("moves beside the size pill when a short gap would put it on top", () => {
		const at = measureLabelAt(short, { x: 155, y: 146 }, labelSize("12"), pill)
		expect(at.x - labelSize("12").w / 2).toBeGreaterThanOrEqual(pill.x + pill.w)
		const across = measureLabelAt({ ...short, axis: "x" }, { x: 155, y: 150 }, labelSize("12"), pill)
		expect(across.y - 8).toBeGreaterThanOrEqual(pill.y + pill.h)
	})
})
