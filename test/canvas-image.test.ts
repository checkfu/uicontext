import { describe, expect, it } from "vitest"
import type { Shape } from "../src/canvas/Scene.ts"
import { CanvasViewportMessage, type CanvasViewportModel, type CanvasViewportProps, idle, reduce } from "../src/canvas/Viewport.core.ts"
import { commit, emptyHistory, storedShapes, storeImages, undo } from "../src/canvas/History.ts"
import { create, patch } from "../src/canvas/Scene.ts"

const model: CanvasViewportModel = {
	camera: { x: 0, y: 0, zoom: 1 }, size: { w: 800, h: 600 }, gesture: idle, hover: null, pointer: null, space: false, alt: false, scope: null,
	editing: null, draft: "", holdDraft: false, revealed: null, pendingReveal: null, trail: [], nonce: "n", counter: 0,
}
const board: Shape = { id: "b", kind: "frame", name: "Board", parent: null, x: 0, y: 0, w: 400, h: 400 }
const props: CanvasViewportProps = { label: "Page", shapes: [board], selection: [], tool: "select" }
const image = (over: Partial<Parameters<typeof CanvasViewportMessage.DroppedImage>[0]> = {}) =>
	CanvasViewportMessage.DroppedImage({ name: "Logo", src: "data:image/png;base64,AA", w: 200, h: 100, x: 100, y: 100, at: true, index: 0, ...over })

describe("images dropped or pasted on the canvas", () => {
	it("lands at its own size, centred where it's dropped, in the board under it, and selected", () => {
		const { events } = reduce(props, model, image())
		expect(events[0]).toMatchObject({ _tag: "RequestedChange", changes: [{ _tag: "Create", shapes: [{ kind: "image", name: "Logo", src: "data:image/png;base64,AA", x: 0, y: 50, w: 200, h: 100, parent: "b" }] }] })
		const shape = (events[0] as { changes: ReadonlyArray<{ shapes: ReadonlyArray<Shape> }> }).changes[0]!.shapes[0]!
		expect(events[1]).toEqual({ _tag: "RequestedSelect", ids: [shape.id] })
	})

	it("shrinks to fit most of the view, goes to the middle when pasted, and fans out several", () => {
		const { events } = reduce(props, model, image({ w: 4000, h: 1000, at: false, index: 1 }))
		const shape = (events[0] as { changes: ReadonlyArray<{ shapes: ReadonlyArray<Shape> }> }).changes[0]!.shapes[0]!
		expect([shape.w, shape.h]).toEqual([640, 160])
		expect([shape.x, shape.y]).toEqual([400 - 320 + 24, 300 - 80 + 24])
	})

	it("does nothing for a viewer", () => {
		expect(reduce({ ...props, can: ["comment"] }, model, image()).events).toEqual([])
	})

	it("pastes text as a text layer in the middle of the view, and copied layers as a paste", () => {
		const text = reduce(props, model, CanvasViewportMessage.PastedText({ text: "Hello" })).events
		expect(text[0]).toMatchObject({ _tag: "RequestedChange", changes: [{ _tag: "Create", shapes: [{ kind: "text", text: "Hello" }] }] })
		const layers = reduce(props, model, CanvasViewportMessage.PastedLayers({ shapes: [board] })).events
		expect(layers).toEqual([{ _tag: "RequestedPaste", shapes: [board] }])
		// an SVG from another app lands in the middle of the view
		const svg = reduce(props, model, CanvasViewportMessage.PastedLayers({ shapes: [{ ...board, x: 0, y: 0, w: 100, h: 40 }], outside: true })).events
		expect(svg).toMatchObject([{ _tag: "RequestedPaste", shapes: [{ x: 400 - 50, y: 300 - 20 }] }])
		// a dropped SVG file lands where it was dropped
		const dropped = reduce(props, model, CanvasViewportMessage.PastedLayers({ shapes: [{ ...board, x: 0, y: 0, w: 100, h: 40 }], outside: true, x: 100, y: 100 })).events
		expect(dropped).toMatchObject([{ _tag: "RequestedPaste", shapes: [{ w: 100 }] }])
		expect((dropped[0] as { shapes: ReadonlyArray<{ x: number }> }).shapes[0]!.x).not.toBe(350)
	})

	it("an app that stores pictures gets a short local preview to store, and the layer waits on it", () => {
		const { events } = reduce({ ...props, uploads: true }, model, image({ src: "blob:x/1", preview: { size: 104_857_600, type: "image/bmp" } }))
		const shape = (events[0] as { changes: ReadonlyArray<{ shapes: ReadonlyArray<Shape> }> }).changes[0]!.shapes[0]!
		expect(shape).toMatchObject({ kind: "image", src: "blob:x/1", uploading: true })
		expect(events[2]).toEqual({ _tag: "RequestedUpload", id: shape.id, name: "Logo", size: 104_857_600, type: "image/bmp", preview: "blob:x/1" })
	})

	it("a stored picture's address replaces its preview in the scene and every undo step, without a step of its own", () => {
		const picture: Shape = { id: "i", kind: "image", name: "Hero", parent: null, x: 0, y: 0, w: 10, h: 10, src: "blob:x/1", uploading: true }
		const placed = commit({ shapes: [board], selection: [], history: emptyHistory }, [create([picture])])
		const moved = commit(placed, [patch([{ id: "i", patch: { x: 20 } }])])
		const stored = storeImages(moved, new Map([["blob:x/1", "https://cdn.example.com/hero.bmp"]]))
		const { uploading: _, ...placedPicture } = picture
		expect(stored.shapes.find((s) => s.id === "i")).toEqual({ ...placedPicture, x: 20, src: "https://cdn.example.com/hero.bmp" })
		expect(stored.history.past.length).toBe(moved.history.past.length)
		expect(undo(stored).shapes.find((s) => s.id === "i")?.src).toBe("https://cdn.example.com/hero.bmp")
		// a scene with nothing waiting stays as it is
		expect(storedShapes([board], new Map([["blob:x/1", "x"]]))[0]).toBe(board)
	})
})
