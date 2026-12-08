import { describe, expect, it } from "vitest"
import { defaultGrid, gridBands, gridPaths, gridSnapLines, type LayoutGrid, setGridField } from "../src/canvas/LayoutGrid.ts"
import { fieldChanges, fieldValue, gridChanges } from "../src/canvas/Properties.ts"
import { applyChanges, indexScene, type Shape } from "../src/canvas/Scene.ts"
import { CanvasViewportMessage, type CanvasViewportModel, type CanvasViewportProps, idle, reduce } from "../src/canvas/Viewport.core.ts"

const frame = { x: 100, y: 0, w: 400, h: 800 }
const columns: LayoutGrid = { id: "g", pattern: "columns", count: 4, gutter: 20, margin: 20, size: 8 }

describe("layout grids", () => {
	it("splits a frame into columns or rows between its margins", () => {
		expect(gridBands(frame, columns)).toEqual([
			{ x: 120, y: 0, w: 75, h: 800 }, { x: 215, y: 0, w: 75, h: 800 }, { x: 310, y: 0, w: 75, h: 800 }, { x: 405, y: 0, w: 75, h: 800 },
		])
		expect(gridBands(frame, { ...columns, pattern: "rows", count: 2 })).toEqual([{ x: 100, y: 20, w: 400, h: 370 }, { x: 100, y: 410, w: 400, h: 370 }])
		// too many to fit
		expect(gridBands(frame, { ...columns, count: 40 })).toEqual([])
	})

	it("snaps to each column's edges and a square grid's lines, and not to a hidden grid", () => {
		expect(gridSnapLines(frame, [columns]).map((l) => l.at)).toEqual([120, 195, 215, 290, 310, 385, 405, 480])
		expect(gridSnapLines({ x: 0, y: 0, w: 32, h: 16 }, [{ ...columns, pattern: "grid" }])).toEqual([
			{ axis: "x", at: 8 }, { axis: "x", at: 16 }, { axis: "x", at: 24 }, { axis: "y", at: 8 },
		])
		expect(gridSnapLines(frame, [{ ...columns, visible: false }])).toEqual([])
	})

	it("draws columns as filled bands and a grid as lines, and leaves out a grid too fine to see", () => {
		const camera = { x: 0, y: 0, zoom: 1 }
		expect(gridPaths(camera, { x: 0, y: 0, w: 100, h: 10 }, [{ ...columns, count: 1, margin: 0 }]).bands).toBe("M0,0L100,0L100,10L0,10Z")
		expect(gridPaths(camera, { x: 0, y: 0, w: 16, h: 8 }, [{ ...columns, pattern: "grid" }]).lines).toBe("M8,0L8,8")
		expect(gridPaths({ ...camera, zoom: 0.25 }, { x: 0, y: 0, w: 16, h: 8 }, [{ ...columns, pattern: "grid" }]).lines).toBe("")
	})

	it("starts with columns that suit the frame, and keeps edits sensible", () => {
		expect(defaultGrid("g", { w: 1440 })).toMatchObject({ count: 12 })
		expect(defaultGrid("g", { w: 390 })).toMatchObject({ count: 4 })
		expect(setGridField(columns, "count", 0).count).toBe(1)
		expect(setGridField(columns, "gutter", -4).gutter).toBe(0)
	})
})

describe("a frame's grid in the properties", () => {
	const shapes: ReadonlyArray<Shape> = [{ id: "f", kind: "frame", name: "F", parent: null, x: 0, y: 0, w: 390, h: 844 }]

	it("adds a grid, edits its numbers, and takes it away", () => {
		const withGrid = applyChanges(shapes, gridChanges(shapes, ["f"], "columns"))
		expect(withGrid[0]!.grids).toEqual([{ ...defaultGrid("f-grid", { w: 390 }), visible: true }])
		const index = indexScene(withGrid)
		expect(fieldValue(index, withGrid[0]!, "gridCount")).toBe(4)
		expect(fieldValue(index, withGrid[0]!, "gridSize")).toBe(null)
		const six = applyChanges(withGrid, fieldChanges(withGrid, ["f"], "gridCount", () => 6))
		expect(six[0]!.grids![0]!.count).toBe(6)
		expect(applyChanges(six, gridChanges(six, ["f"], null))[0]!.grids).toEqual([])
	})
})

describe("moving inside a frame with a layout grid", () => {
	const shapes: ReadonlyArray<Shape> = [
		{ id: "f", kind: "frame", name: "F", parent: null, x: 0, y: 0, w: 400, h: 400, grids: [{ ...columns, count: 3, gutter: 10, margin: 10 }] },
		{ id: "a", kind: "rect", name: "A", parent: "f", x: 10, y: 300, w: 50, h: 50 },
	]
	const props: CanvasViewportProps = { label: "Page", shapes, selection: ["a"], tool: "select" }
	const model: CanvasViewportModel = {
		camera: { x: 0, y: 0, zoom: 1 }, size: { w: 800, h: 600 }, gesture: idle, hover: null, pointer: null, space: false, alt: false, scope: null,
		editing: null, draft: "", holdDraft: false, revealed: null, pendingReveal: null, trail: [], nonce: "n", counter: 0,
	}
	const keys = { shift: false, alt: false, mod: false }
	const dragTo = (x: number, p = props) => {
		const a = reduce(p, model, CanvasViewportMessage.PressedPointer({ x: 20, y: 320, button: 0, clicks: 1, target: "a", handle: null, label: false, ...keys }))
		return reduce(p, a.model, CanvasViewportMessage.MovedPointer({ x, y: 320, target: "a", pressed: true, ...keys })).model.gesture
	}

	it("lands a layer's edge on the column edge near it", () => {
		// the left edge would sit at 137: the second column starts at 140
		expect(dragTo(147)).toMatchObject({ _tag: "Moving", dx: 130 })
	})

	it("ignores the grid when grids are off", () => {
		expect(dragTo(147, { ...props, layoutGrids: false })).toMatchObject({ _tag: "Moving", dx: 127 })
	})
})
