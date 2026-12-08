import { describe, expect, it } from "vitest"
import { fitBounds, gridSpacing, panBy, stepZoom, toScreen, toWorld, zoomAt, zoomLabel } from "../src/canvas/Camera.ts"
import { parseHex, rgbToHsl, rgbToHsv, hslToRgb, hsvToRgb, toHex } from "../src/canvas/Color.ts"
import { commit, type Edit, emptyHistory, redo, undo } from "../src/canvas/History.ts"
import { alignChanges, applyChanges, distributeChanges, indexScene, moveChanges, resizeBox, runCommand, type Shape } from "../src/canvas/Scene.ts"
import { measureBetween, nearestGaps, snapEdges, snapMove } from "../src/canvas/Snap.ts"

const rect = (id: string, x: number, y: number, w = 100, h = 50, parent: string | null = null): Shape =>
	({ id, kind: "rect", name: id, parent, x, y, w, h })

describe("camera", () => {
	it("keeps the point under the cursor still while zooming", () => {
		const camera = { x: 120, y: -40, zoom: 0.75 }
		const anchor = { x: 300, y: 200 }
		const before = toWorld(camera, anchor)
		const after = toWorld(zoomAt(camera, anchor, 3.2), anchor)
		expect(after.x).toBeCloseTo(before.x)
		expect(after.y).toBeCloseTo(before.y)
	})

	it("pans by screen pixels at any zoom", () => {
		const camera = panBy({ x: 0, y: 0, zoom: 2 }, 100, -50)
		expect(toScreen(camera, { x: 0, y: 0 })).toEqual({ x: 100, y: -50 })
	})

	it("steps through zoom stops and fits bounds", () => {
		expect(stepZoom(1, 1)).toBe(1.5)
		expect(stepZoom(1, -1)).toBe(0.75)
		expect(stepZoom(0.8, -1)).toBe(0.75)
		const fit = fitBounds({ x: 0, y: 0, w: 1000, h: 500 }, { w: 628, h: 400 }, { padding: 64 })
		expect(fit.zoom).toBeCloseTo(0.5)
		// a toolbar over the top and a prompt over the bottom: the box fits and centres in what's left
		const clear = fitBounds({ x: 0, y: 0, w: 100, h: 400 }, { w: 800, h: 600 }, { padding: 20, maxZoom: 8, insets: { top: 60, bottom: 60 } })
		const top = toScreen(clear, { x: 0, y: 0 }).y, bottom = toScreen(clear, { x: 0, y: 400 }).y
		expect([top, bottom].map((v) => Math.round(v))).toEqual([80, 520])
		expect(zoomLabel(16)).toBe("1,600%")
		expect(gridSpacing(0.1)).toBeGreaterThanOrEqual(12)
	})
})

describe("scene", () => {
	const frame: Shape = { id: "f", kind: "frame", name: "Home", parent: null, x: 0, y: 0, w: 400, h: 300 }
	const shapes = [frame, rect("a", 10, 10, 100, 50, "f"), rect("b", 200, 10, 100, 50, "f"), rect("c", 500, 0)]

	it("moves a frame with its children", () => {
		const next = applyChanges(shapes, [moveChanges(shapes, ["f"], 10, 20)])
		expect(next.find((s) => s.id === "a")).toMatchObject({ x: 20, y: 30 })
		expect(next.find((s) => s.id === "c")).toMatchObject({ x: 500, y: 0 })
	})

	it("aligns one shape to its frame and several to each other", () => {
		const right = applyChanges(shapes, alignChanges(shapes, ["a"], "right"))
		expect(right.find((s) => s.id === "a")!.x).toBe(300)
		const top = applyChanges(shapes, alignChanges(shapes, ["b", "c"], "bottom"))
		expect(top.find((s) => s.id === "c")!.y).toBe(10)
	})

	it("distributes three shapes evenly", () => {
		const row = [rect("1", 0, 0), rect("2", 130, 0), rect("3", 400, 0)]
		const next = applyChanges(row, distributeChanges(row, ["1", "2", "3"], "x"))
		expect(next.find((s) => s.id === "2")!.x).toBe(200)
		// gaps that don't divide evenly still land on whole pixels
		const odd = [rect("1", 0, 0), rect("2", 130, 0), rect("3", 401, 0), rect("4", 700, 0)]
		const spaced = applyChanges(odd, distributeChanges(odd, ["1", "2", "3", "4"], "x"))
		expect(spaced.every((s) => Number.isInteger(s.x))).toBe(true)
	})

	it("groups and ungroups, keeping paint order", () => {
		const grouped = runCommand(shapes, ["a", "b"], "group", (n) => `g${n}`)
		const next = applyChanges(shapes, grouped.changes)
		const group = next.find((s) => s.id === "g0")!
		expect(group).toMatchObject({ parent: "f", x: 10, y: 10, w: 290, h: 50 })
		expect(next.filter((s) => s.parent === "g0").map((s) => s.id)).toEqual(["a", "b"])
		const ungrouped = runCommand(next, ["g0"], "ungroup", (n) => `x${n}`)
		const back = applyChanges(next, ungrouped.changes)
		expect(back.some((s) => s.id === "g0")).toBe(false)
		expect(back.filter((s) => s.parent === "f").map((s) => s.id)).toEqual(["a", "b"])
	})

	it("brings forward and sends back among siblings", () => {
		const front = applyChanges(shapes, runCommand(shapes, ["a"], "forward", String).changes)
		expect(front.filter((s) => s.parent === "f").map((s) => s.id)).toEqual(["b", "a"])
		const back = applyChanges(front, runCommand(front, ["a"], "back", String).changes)
		expect(back.filter((s) => s.parent === "f").map((s) => s.id)).toEqual(["a", "b"])
	})

	it("duplicates a frame with fresh ids for everything inside", () => {
		const copy = runCommand(shapes, ["f"], "duplicate", (n) => `copy${n}`)
		const next = applyChanges(shapes, copy.changes)
		expect(copy.selection).toEqual(["copy0"])
		expect(next.filter((s) => s.parent === "copy0")).toHaveLength(2)
	})

	it("resizes from a handle, keeps proportions with Shift, and flips past the edge", () => {
		const b = { x: 0, y: 0, w: 100, h: 50 }
		expect(resizeBox(b, "se", 20, 10)).toEqual({ x: 0, y: 0, w: 120, h: 60 })
		expect(resizeBox(b, "e", 50, 0, { keepRatio: true })).toMatchObject({ w: 150, h: 75 })
		expect(resizeBox(b, "w", 150, 0)).toEqual({ x: 100, y: 0, w: 50, h: 50 })
	})

	it("lays out an auto-layout frame and hugs its children", () => {
		const stack: Shape = { id: "s", kind: "frame", name: "Stack", parent: null, x: 0, y: 0, w: 10, h: 10, sizingW: "hug", sizingH: "hug",
			layout: { direction: "column", gap: 8, padding: [16, 16, 16, 16], alignX: "start", alignY: "start" } }
		const next = applyChanges([stack, rect("1", 300, 300, 80, 20, "s"), rect("2", 0, 0, 120, 30, "s")], [])
		expect(next.find((s) => s.id === "s")).toMatchObject({ w: 152, h: 90 })
		expect(next.find((s) => s.id === "2")).toMatchObject({ x: 16, y: 44 })
	})

	it("keeps connector ends attached when their shapes move", () => {
		const arrow: Shape = { id: "ar", kind: "arrow", name: "Arrow", x: 0, y: 0, w: 0, h: 0, from: { x: 0, y: 0, shape: "c" }, to: { x: 900, y: 25 } }
		const scene = [...shapes, arrow]
		const moved = applyChanges(scene, [moveChanges(scene, ["c"], 0, 100)])
		const index = indexScene(moved)
		expect(index.byId.get("ar")!.from!.shape).toBe("c")
		const removed = applyChanges(moved, runCommand(moved, ["c"], "delete", String).changes)
		expect(removed.find((s) => s.id === "ar")!.from!.shape).toBeUndefined()
	})
})

describe("snapping", () => {
	it("snaps edges and centres within the threshold, with a guide", () => {
		const result = snapMove({ x: 103, y: 200, w: 50, h: 50 }, [{ x: 0, y: 0, w: 100, h: 100 }], 5)
		expect(result.dx).toBe(-3)
		expect(result.guides.some((g) => g.axis === "x" && g.at === 100)).toBe(true)
	})

	it("evens the gaps between two neighbours", () => {
		const result = snapMove({ x: 152, y: 0, w: 50, h: 50 }, [{ x: 0, y: 0, w: 100, h: 50 }, { x: 300, y: 300, w: 100, h: 50 }, { x: 250, y: 0, w: 100, h: 50 }], 4)
		expect(result.dx).toBe(-2)
		expect(result.gaps.map((g) => g.size)).toEqual([50, 50])
	})

	it("matches a neighbour's size on a resize when no edge lines up, and marks both", () => {
		// the right edge pulled to 118 wide; the neighbour, far off, is 120
		const r = snapEdges({ x: 0, y: 0, w: 118, h: 40 }, [{ x: 500, y: 300, w: 120, h: 80 }], 4, { x: "end", y: null })
		expect(r.box).toEqual({ x: 0, y: 0, w: 120, h: 40 })
		expect(r.gaps.map((g) => [g.from, g.to, g.size])).toEqual([[0, 120, 120], [500, 620, 120]])
		// from the left edge the right one stays put
		expect(snapEdges({ x: 2, y: 0, w: 118, h: 40 }, [{ x: 500, y: 300, w: 120, h: 80 }], 4, { x: "start", y: null }).box).toEqual({ x: 0, y: 0, w: 120, h: 40 })
		// an edge that lines up wins
		expect(snapEdges({ x: 0, y: 0, w: 118, h: 40 }, [{ x: 120, y: 300, w: 300, h: 80 }, { x: 500, y: 300, w: 119, h: 80 }], 4, { x: "end", y: null }).gaps).toEqual([])
	})

	it("measures from a dragged box to the nearest edge on each side", () => {
		const frame = { x: 0, y: 0, w: 400, h: 400 }
		const right = { x: 200, y: 50, w: 50, h: 50 }
		const below = { x: 300, y: 300, w: 50, h: 50 }
		const hints = nearestGaps({ x: 100, y: 60, w: 60, h: 30 }, [frame, right, below], ["left", "right", "top", "bottom"])
		// a neighbour beside it, the frame's inner edges elsewhere; the one off to the side doesn't count
		expect(hints.map((m) => [m.axis, m.from, m.to])).toEqual([["x", 0, 100], ["x", 160, 200], ["y", 0, 60], ["y", 90, 400]])
	})

	it("measures to a container's inner edges", () => {
		const m = measureBetween({ x: 10, y: 20, w: 30, h: 30 }, { x: 0, y: 0, w: 100, h: 100 })
		expect(m.map((x) => x.size)).toEqual([10, 60, 20, 50])
	})
})

describe("history", () => {
	it("undoes and redoes, merging a burst", () => {
		let state: Edit = { shapes: [rect("a", 0, 0)], selection: ["a"], history: emptyHistory }
		state = commit(state, [moveChanges(state.shapes, ["a"], 1, 0)], { group: "nudge" })
		state = commit(state, [moveChanges(state.shapes, ["a"], 1, 0)], { group: "nudge" })
		expect(state.shapes[0]!.x).toBe(2)
		state = undo(state)
		expect(state.shapes[0]!.x).toBe(0)
		state = redo(state)
		expect(state.shapes[0]!.x).toBe(2)
	})
})

describe("color", () => {
	it("round-trips hex, HSV and HSL", () => {
		const c = parseHex("#3D7EFF")!
		expect(toHex(hsvToRgb(rgbToHsv(c)))).toBe("#3D7EFF")
		expect(toHex(hslToRgb(rgbToHsl(c)))).toBe("#3D7EFF")
		expect(parseHex("f80")).toMatchObject({ r: 255, g: 136, b: 0 })
		expect(toHex({ r: 0, g: 0, b: 0, a: 0.5 })).toBe("#00000080")
		expect(parseHex("nope")).toBeNull()
	})
})
