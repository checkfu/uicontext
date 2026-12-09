import { describe, expect, it } from "vitest"
import { coverIds, exportBounds } from "../src/canvas/Export.ts"
import { box, mainCluster } from "../src/canvas/Geometry.ts"
import { CanvasViewportMessage, type CanvasViewportModel, idle, reduce } from "../src/canvas/Viewport.core.ts"
import { worstBoards } from "../src/templates/whiteboard/services/worst.ts"

// A board opens on its content, and its cover shows it, even with a note left far off in a corner
// (the whiteboard's edge fixture: a note 60,000 away). Zoom to fit still shows everything.

const edge = worstBoards.find((b) => b.id === "edge")!
const start: CanvasViewportModel = {
	camera: { x: 0, y: 0, zoom: 1 }, size: { w: 0, h: 0 }, gesture: idle, hover: null, pointer: null, space: false, alt: false, scope: null,
	editing: null, draft: "", holdDraft: false, revealed: null, pendingReveal: null, trail: [], nonce: "n", counter: 0,
}
const props = { label: "Board", shapes: edge.shapes, selection: [], tool: "select" as const, sketch: true }
const keys = { shift: true, alt: false, mod: false }

describe("a board with a note far off in a corner", () => {
	it("opens on the body of the board, not zoomed out to a speck", () => {
		const opened = reduce(props, start, CanvasViewportMessage.MeasuredViewport({ w: 1440, h: 900 })).model
		// the widest thing on it is a frame 12,000 across
		expect(opened.camera.zoom).toBeGreaterThan(0.09)
		const stray = edge.shapes.find((s) => s.id === "e-far")!
		const left = -opened.camera.x / opened.camera.zoom
		expect(stray.x).toBeGreaterThan(left + 1440 / opened.camera.zoom)
	})

	it("still shows everything on Zoom to fit", () => {
		const opened = reduce(props, start, CanvasViewportMessage.MeasuredViewport({ w: 1440, h: 900 })).model
		const all = reduce(props, opened, CanvasViewportMessage.PressedKey({ key: "1", ...keys, repeat: false })).model
		expect(all.camera.zoom).toBeLessThan(0.05)
	})

	it("leaves the stray note off its cover", () => {
		const ids = coverIds(edge.shapes)
		expect(ids).toBeDefined()
		expect(ids).not.toContain("e-far")
		const cover = exportBounds(edge.shapes, ids)!
		const whole = exportBounds(edge.shapes)!
		expect(cover.w).toBeLessThan(whole.w / 3)
		expect(cover.h).toBeLessThan(whole.h / 10)
	})

	it("keeps a board that has no stray as it is", () => {
		const board = worstBoards.find((b) => b.id === "edge")!.shapes.filter((s) => s.id !== "e-far")
		expect(coverIds(board)).toBeUndefined()
	})
})

describe("the body of a scene", () => {
	const note = (x: number, y: number) => box(x, y, 180, 180)

	it("keeps groups of a similar size, however far apart", () => {
		expect(mainCluster([note(0, 0), note(60_000, 0)])).toEqual([0, 1])
		expect(mainCluster([note(0, 0), note(200, 0), note(60_000, 0), note(60_200, 0)])).toEqual([0, 1, 2, 3])
	})

	it("drops a stray far from a group ten times its size", () => {
		const group = Array.from({ length: 10 }, (_, i) => note(i * 200, 0))
		expect(mainCluster([...group, note(60_000, -40_000)])).toEqual(group.map((_, i) => i))
		// within reach, it's part of the group
		expect(mainCluster([...group, note(2_400, 1_500)])).toHaveLength(11)
	})

	it("joins boxes through one many screens wide", () => {
		const wide = box(0, 0, 3_000_000, 600)
		const group = Array.from({ length: 10 }, (_, i) => note(2_000_000 + i * 200, 1_000))
		expect(mainCluster([wide, ...group, note(0, 900_000)])).toHaveLength(11)
	})
})
