import { describe, expect, it } from "vitest"
import { dropGuide, guideAt, markLabel, rulerAt, rulerMarks, rulerStep } from "../src/canvas/Rulers.ts"
import { indexScene, type Shape } from "../src/canvas/Scene.ts"
import { snapEdges, snapMove } from "../src/canvas/Snap.ts"
import { CanvasViewportMessage, type CanvasViewportModel, type CanvasViewportProps, idle, previewOf, reduce } from "../src/canvas/Viewport.core.ts"

describe("rulers", () => {
	it("marks round numbers far enough apart to read, at any zoom", () => {
		expect(rulerStep(1)).toEqual({ major: 100, minor: 20 })
		expect(rulerStep(4)).toEqual({ major: 20, minor: 5 })
		expect(rulerStep(0.1)).toEqual({ major: 1000, minor: 200 })
		expect(rulerMarks(-30, 250, 100)).toEqual([0, 100, 200])
		expect(markLabel(1200)).toBe("1,200")
		expect(markLabel(-0)).toBe("0")
	})

	it("knows which ruler a point is on, and which guide is under it", () => {
		expect(rulerAt({ x: 200, y: 10 })).toBe("y")
		expect(rulerAt({ x: 10, y: 200 })).toBe("x")
		expect(rulerAt({ x: 10, y: 10 })).toBe(null)
		const camera = { x: 0, y: 0, zoom: 2 }
		expect(guideAt(camera, [{ axis: "x", at: 50 }, { axis: "y", at: 10 }], { x: 102, y: 300 })).toBe(0)
		expect(guideAt(camera, [{ axis: "x", at: 50 }], { x: 110, y: 300 })).toBe(-1)
	})

	it("adds, moves and deletes guides", () => {
		const guides = [{ axis: "x" as const, at: 10 }]
		expect(dropGuide(guides, { axis: "y", index: -1, at: 40 }, false)).toEqual([...guides, { axis: "y", at: 40 }])
		expect(dropGuide(guides, { axis: "x", index: 0, at: 30 }, false)).toEqual([{ axis: "x", at: 30 }])
		expect(dropGuide(guides, { axis: "x", index: 0, at: 30 }, true)).toEqual([])
	})

	it("snaps a move and a resize to a guide", () => {
		const lines = [{ axis: "x" as const, at: 103 }]
		expect(snapMove({ x: 0, y: 0, w: 100, h: 50 }, [], 5, lines).dx).toBe(3)
		expect(snapEdges({ x: 0, y: 0, w: 98, h: 50 }, [], 5, { x: "end", y: null }, lines).box.w).toBe(103)
	})
})

describe("dragging a guide on the canvas", () => {
	const shapes: ReadonlyArray<Shape> = [{ id: "a", kind: "rect", name: "A", parent: null, x: 100, y: 100, w: 50, h: 50 }]
	const props: CanvasViewportProps = { label: "Page", shapes, selection: [], tool: "select", rulers: true, guides: [{ axis: "x", at: 300 }] }
	const model: CanvasViewportModel = {
		camera: { x: 0, y: 0, zoom: 1 }, size: { w: 800, h: 600 }, gesture: idle, hover: null, pointer: null, space: false, alt: false, scope: null,
		editing: null, draft: "", holdDraft: false, revealed: null, pendingReveal: null, trail: [], nonce: "n", counter: 0,
	}
	const keys = { shift: false, alt: false, mod: false }
	const press = (x: number, y: number) => CanvasViewportMessage.PressedPointer({ x, y, button: 0, clicks: 1, target: null, handle: null, label: false, ...keys })
	const move = (x: number, y: number) => CanvasViewportMessage.MovedPointer({ x, y, target: null, pressed: true, ...keys })
	const release = (x: number, y: number) => CanvasViewportMessage.ReleasedPointer({ x, y, target: null, ...keys })
	const drag = (from: readonly [number, number], to: readonly [number, number], p = props) => {
		const a = reduce(p, model, press(...from))
		const b = reduce(p, a.model, move(...to))
		return reduce(p, b.model, release(...to)).events
	}

	it("pulls a new guide from the top ruler", () => {
		expect(drag([400, 10], [400, 240])).toEqual([{ _tag: "RequestedGuides", guides: [{ axis: "x", at: 300 }, { axis: "y", at: 240 }] }])
	})

	it("moves a guide, and deletes it when dropped on its ruler", () => {
		expect(drag([301, 400], [350, 400])).toEqual([{ _tag: "RequestedGuides", guides: [{ axis: "x", at: 350 }] }])
		expect(drag([301, 400], [8, 400])).toEqual([{ _tag: "RequestedGuides", guides: [] }])
	})

	it("saves nothing for a click on a guide that leaves it in place", () => {
		const a = reduce(props, model, press(301, 400))
		expect(reduce(props, a.model, release(301, 400)).events).toEqual([])
	})

	it("adds nothing for a press on a ruler, and nothing without edit", () => {
		expect(drag([400, 10], [420, 12])).toEqual([])
		expect(drag([400, 10], [400, 240], { ...props, can: ["comment"] })).toEqual([])
	})
})

describe("the minimap", () => {
	it("moves the camera to the point pressed on it", () => {
		const shapes: ReadonlyArray<Shape> = [{ id: "a", kind: "rect", name: "A", parent: null, x: 0, y: 0, w: 1000, h: 1000 }]
		const props: CanvasViewportProps = { label: "Page", shapes, selection: [], tool: "select", minimap: true }
		const model: CanvasViewportModel = {
			camera: { x: 0, y: 0, zoom: 1 }, size: { w: 400, h: 300 }, gesture: idle, hover: null, pointer: null, space: false, alt: false, scope: null,
			editing: null, draft: "", holdDraft: false, revealed: null, pendingReveal: null, trail: [], nonce: "n", counter: 0,
		}
		const camera = reduce(props, model, CanvasViewportMessage.PressedMinimap({ x: 0.5, y: 0.5 })).model.camera
		expect({ x: camera.x + 200, y: camera.y + 150 }).toEqual({ x: 500, y: 500 })
	})
})

describe("dragging an auto-layout frame's spacing", () => {
	const shapes: ReadonlyArray<Shape> = [
		{ id: "row", kind: "frame", name: "Row", parent: null, x: 0, y: 0, w: 300, h: 100, layout: { direction: "row", gap: 10, padding: [8, 8, 8, 8], alignX: "start", alignY: "start" } },
		{ id: "a", kind: "rect", name: "A", parent: "row", x: 8, y: 8, w: 50, h: 50 },
		{ id: "b", kind: "rect", name: "B", parent: "row", x: 68, y: 8, w: 50, h: 50 },
	]
	const props: CanvasViewportProps = { label: "Page", shapes, selection: ["row"], tool: "select" }
	const model: CanvasViewportModel = {
		camera: { x: 0, y: 0, zoom: 1 }, size: { w: 800, h: 600 }, gesture: idle, hover: null, pointer: null, space: false, alt: false, scope: null,
		editing: null, draft: "", holdDraft: false, revealed: null, pendingReveal: null, trail: [], nonce: "n", counter: 0,
	}
	const keys = { shift: false, alt: false, mod: false }

	it("widens the gap as it's dragged, lays the children out live, and asks for the change on release", () => {
		const a = reduce(props, model, CanvasViewportMessage.PressedPointer({ x: 63, y: 30, button: 0, clicks: 1, target: "row", handle: "gap", label: false, ...keys }))
		const b = reduce(props, a.model, CanvasViewportMessage.MovedPointer({ x: 75, y: 30, target: null, pressed: true, ...keys }))
		expect(previewOf(props, indexScene(shapes), b.model.gesture).get("b")?.x).toBe(80)
		const c = reduce(props, b.model, CanvasViewportMessage.ReleasedPointer({ x: 75, y: 30, target: null, ...keys }))
		expect(c.events).toEqual([{ _tag: "RequestedChange", changes: [{ _tag: "Patch", patches: [{ id: "row", patch: { layout: { ...shapes[0]!.layout!, gap: 22 } } }] }] }])
	})

	it("grows a padding into the frame", () => {
		const a = reduce(props, model, CanvasViewportMessage.PressedPointer({ x: 150, y: 96, button: 0, clicks: 1, target: "row", handle: "pad-bottom", label: false, ...keys }))
		const b = reduce(props, a.model, CanvasViewportMessage.MovedPointer({ x: 150, y: 90, target: null, pressed: true, ...keys }))
		expect(b.model.gesture).toMatchObject({ _tag: "Spacing", value: 14 })
	})

	const padded: CanvasViewportProps = { ...props, shapes: [{ ...shapes[0]!, layout: { ...shapes[0]!.layout!, padding: [8, 20, 8, 8] } }, ...shapes.slice(1)] }
	const drag = (p: CanvasViewportProps, handle: "pad-top" | "pad-bottom" | "gap", from: { x: number; y: number }, to: { x: number; y: number }, held = keys, zoom = 1) => {
		const m = { ...model, camera: { x: 0, y: 0, zoom } }
		const a = reduce(p, m, CanvasViewportMessage.PressedPointer({ ...from, button: 0, clicks: 1, target: "row", handle, label: false, ...held }))
		const b = reduce(p, a.model, CanvasViewportMessage.MovedPointer({ ...to, target: null, pressed: true, ...held }))
		return { gesture: b.model.gesture, release: reduce(p, b.model, CanvasViewportMessage.ReleasedPointer({ ...to, target: null, ...held })).events }
	}

	it("snaps a padding to another side's value or the gap within a couple of screen pixels", () => {
		// 8 + 11 = 19 is a pixel from the right padding's 20
		expect(drag(padded, "pad-top", { x: 150, y: 4 }, { x: 150, y: 15 }).gesture).toMatchObject({ value: 20, hit: 20 })
		// 8 + 3 = 11 is a pixel from the gap's 10
		expect(drag(padded, "pad-top", { x: 150, y: 4 }, { x: 150, y: 7 }).gesture).toMatchObject({ value: 10, hit: 10 })
		// 8 + 6 = 14 is far from both
		expect(drag(padded, "pad-top", { x: 150, y: 4 }, { x: 150, y: 10 }).gesture).toMatchObject({ value: 14, hit: null })
		// zoomed out, the same couple of screen pixels reach further: 17 is three world pixels from 20
		expect(drag(padded, "pad-top", { x: 75, y: 2 }, { x: 75, y: 6.5 }, keys, 0.5).gesture).toMatchObject({ value: 20, hit: 20 })
	})

	it("sets the opposite side with Alt, and all four with Shift", () => {
		const alt = drag(props, "pad-top", { x: 150, y: 4 }, { x: 150, y: 10 }, { ...keys, alt: true })
		expect(alt.gesture).toMatchObject({ value: 14, sides: "pair" })
		expect(alt.release).toEqual([{ _tag: "RequestedChange", changes: [{ _tag: "Patch", patches: [{ id: "row", patch: { layout: { ...shapes[0]!.layout!, padding: [14, 8, 14, 8] } } }] }] }])
		const all = drag(props, "pad-bottom", { x: 150, y: 96 }, { x: 150, y: 90 }, { ...keys, shift: true })
		expect(all.release).toEqual([{ _tag: "RequestedChange", changes: [{ _tag: "Patch", patches: [{ id: "row", patch: { layout: { ...shapes[0]!.layout!, padding: [14, 14, 14, 14] } } }] }] }])
	})
})

describe("Tab through layers", () => {
	const shapes: ReadonlyArray<Shape> = [
		{ id: "f", kind: "frame", name: "F", parent: null, x: 0, y: 0, w: 300, h: 300 },
		{ id: "a", kind: "rect", name: "A", parent: "f", x: 0, y: 0, w: 10, h: 10 },
		{ id: "b", kind: "rect", name: "B", parent: "f", x: 20, y: 0, w: 10, h: 10, hidden: true },
		{ id: "c", kind: "rect", name: "C", parent: "f", x: 40, y: 0, w: 10, h: 10 },
	]
	const model: CanvasViewportModel = {
		camera: { x: 0, y: 0, zoom: 1 }, size: { w: 800, h: 600 }, gesture: idle, hover: null, pointer: null, space: false, alt: false, scope: null,
		editing: null, draft: "", holdDraft: false, revealed: null, pendingReveal: null, trail: [], nonce: "n", counter: 0,
	}
	const tab = (selection: ReadonlyArray<string>, shift = false) =>
		reduce({ label: "Page", shapes, selection, tool: "select" }, model, CanvasViewportMessage.PressedKey({ key: "Tab", repeat: false, shift, alt: false, mod: false })).events

	it("selects the next sibling, skipping hidden ones, and wraps; Shift goes back", () => {
		expect(tab(["a"])).toEqual([{ _tag: "RequestedSelect", ids: ["c"] }])
		expect(tab(["c"])).toEqual([{ _tag: "RequestedSelect", ids: ["a"] }])
		expect(tab(["a"], true)).toEqual([{ _tag: "RequestedSelect", ids: ["c"] }])
		expect(tab([])).toEqual([])
	})
})
