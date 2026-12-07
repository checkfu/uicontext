import { describe, expect, it } from "vitest"
import { handleAt, pickAt, shapeAt, shapesIn } from "../src/canvas/Hit.ts"
import { indexScene, type Shape } from "../src/canvas/Scene.ts"

const shape = (id: string, kind: Shape["kind"], x: number, y: number, w: number, h: number, extra: Partial<Shape> = {}): Shape =>
	({ id, kind, name: id, parent: null, x, y, w, h, ...extra })

const at = (shapes: ReadonlyArray<Shape>, x: number, y: number, zoom = 1, slop = 4) => shapeAt(indexScene(shapes), { x, y }, { zoom, slop })

describe("shapeAt", () => {
	it("takes the shape drawn last, and the deepest one inside a frame", () => {
		const shapes = [
			shape("board", "frame", 0, 0, 400, 300),
			shape("card", "rect", 20, 20, 100, 100, { parent: "board" }),
			shape("label", "text", 30, 30, 60, 20, { parent: "board" }),
			shape("over", "rect", 300, 200, 200, 200),
		]
		expect(at(shapes, 40, 35)).toBe("label")
		expect(at(shapes, 100, 100)).toBe("card")
		expect(at(shapes, 200, 50)).toBe("board")
		expect(at(shapes, 350, 250)).toBe("over")
		expect(at(shapes, 900, 900)).toBe(null)
	})

	it("follows the outline of ellipses and diamonds, and a turned box", () => {
		const shapes = [shape("e", "ellipse", 0, 0, 100, 100), shape("d", "diamond", 200, 0, 100, 100), shape("t", "rect", 400, 0, 100, 20, { rotation: 90 })]
		expect(at(shapes, 50, 50)).toBe("e")
		expect(at(shapes, 4, 4)).toBe(null)
		expect(at(shapes, 250, 50)).toBe("d")
		expect(at(shapes, 210, 10)).toBe(null)
		// a 100×20 bar turned upright runs from y -40 to 60 around x 450
		expect(at(shapes, 450, -30)).toBe("t")
		expect(at(shapes, 410, 10)).toBe(null)
	})

	it("hits thin lines and ink within a few screen pixels, at any zoom", () => {
		const shapes = [
			shape("line", "line", 0, 0, 100, 0, { from: { x: 0, y: 0 }, to: { x: 100, y: 0 } }),
			shape("ink", "draw", 0, 100, 100, 100, { points: [[0, 0], [100, 100]] }),
		]
		expect(at(shapes, 50, 3)).toBe("line")
		expect(at(shapes, 50, 10)).toBe(null)
		// zoomed out to a quarter, 3 screen pixels reach 12 world units
		expect(at(shapes, 50, 10, 0.25)).toBe("line")
		expect(at(shapes, 50, 152)).toBe("ink")
		expect(at(shapes, 90, 110)).toBe(null)
	})

	it("skips hidden shapes and what a clipping frame cuts off", () => {
		const shapes = [
			shape("f", "frame", 0, 0, 100, 100, { clip: true }),
			shape("spill", "rect", 50, 50, 200, 200, { parent: "f" }),
			shape("gone", "rect", 300, 0, 50, 50, { hidden: true }),
		]
		expect(at(shapes, 75, 75)).toBe("spill")
		expect(at(shapes, 150, 150)).toBe(null)
		expect(at(shapes, 320, 20)).toBe(null)
	})

	it("turns a child with its turned frame", () => {
		const shapes = [shape("f", "frame", 0, 0, 200, 200, { rotation: 180 }), shape("c", "rect", 0, 0, 50, 50, { parent: "f" })]
		// half a turn puts the child's corner at the far corner of the frame
		expect(at(shapes, 175, 175)).toBe("c")
		expect(at(shapes, 25, 25)).toBe("f")
	})
})

describe("pickAt and shapesIn", () => {
	const shapes = [
		shape("board", "frame", 0, 0, 400, 300),
		shape("group", "group", 20, 20, 200, 100, { parent: "board" }),
		shape("a", "rect", 20, 20, 80, 80, { parent: "group" }),
		shape("locked", "rect", 300, 0, 50, 50, { locked: true }),
		shape("free", "rect", 500, 0, 50, 50),
	]
	const index = indexScene(shapes)

	it("picks a board's child, the leaf with Mod, and nothing on a board's empty area", () => {
		expect(pickAt(index, { x: 50, y: 50 }, { zoom: 1 })).toBe("group")
		expect(pickAt(index, { x: 50, y: 50 }, { zoom: 1, deep: true })).toBe("a")
		expect(pickAt(index, { x: 50, y: 50 }, { zoom: 1, scope: "group" })).toBe("a")
		expect(pickAt(index, { x: 350, y: 250 }, { zoom: 1 })).toBe(null)
		expect(pickAt(index, { x: 310, y: 10 }, { zoom: 1 })).toBe(null)
	})

	it("takes what a marquee touches", () => {
		expect(shapesIn(index, { x: 420, y: -10, w: 400, h: 100 })).toEqual(["free"])
		expect(shapesIn(index, { x: 0, y: 0, w: 30, h: 30 }, "board")).toEqual(["group"])
	})
})

describe("handleAt", () => {
	const camera = { x: 0, y: 0, zoom: 1 }
	const b = { x: 100, y: 100, w: 200, h: 100 }
	const options = { resizable: true, rotatable: true }

	it("finds corners, then edges, then the rotate zone outside a corner", () => {
		expect(handleAt(camera, b, 0, { x: 102, y: 98 }, options)).toBe("nw")
		expect(handleAt(camera, b, 0, { x: 300, y: 200 }, options)).toBe("se")
		expect(handleAt(camera, b, 0, { x: 200, y: 101 }, options)).toBe("n")
		expect(handleAt(camera, b, 0, { x: 90, y: 90 }, options)).toBe("rotate")
		expect(handleAt(camera, b, 0, { x: 200, y: 150 }, options)).toBe(null)
		expect(handleAt(camera, b, 0, { x: 90, y: 90 }, { ...options, rotatable: false })).toBe(null)
	})

	it("turns the handles with the box, and reaches further for a finger", () => {
		// a quarter turn about (200, 150) puts the top left corner at (250, 50)
		expect(handleAt(camera, b, 90, { x: 250, y: 50 }, options)).toBe("nw")
		expect(handleAt(camera, b, 0, { x: 114, y: 114 }, options)).toBe(null)
		expect(handleAt(camera, b, 0, { x: 114, y: 114 }, { ...options, reach: 22 })).toBe("nw")
	})
})
