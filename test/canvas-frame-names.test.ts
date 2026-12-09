import { describe, expect, it } from "vitest"
import { namedFrames } from "../src/canvas/Viewport.core.ts"

// A frame's name sits in a strip above it. Frames packed closer than that strip would wear the
// next one's name over their bottom edge, so those names step aside.

const frame = (id: string, x: number, y: number) => ({ id, x, y, w: 360, h: 760 })

describe("frame names", () => {
	it("names every frame with room above it", () => {
		const frames = [frame("a", 0, 0), frame("b", 440, 0), frame("c", 0, 1000)]
		expect([...namedFrames(frames, 0.5, 20)].sort()).toEqual(["a", "b", "c"])
	})

	it("drops the name of a frame packed under another at a small zoom, and keeps it zoomed in", () => {
		const frames = [frame("a", 0, 0), frame("b", 0, 840)]
		// 80 world points between them: 10 screen points at 12.5%, too few for a 20-point name
		expect([...namedFrames(frames, 0.125, 20)]).toEqual(["a"])
		expect([...namedFrames(frames, 1, 20)].sort()).toEqual(["a", "b"])
	})

	it("keeps a selected frame's name, and a neighbour that only touches doesn't count", () => {
		expect([...namedFrames([frame("a", 0, 0), frame("b", 0, 840)], 0.125, 20, ["b"])].sort()).toEqual(["a", "b"])
		expect([...namedFrames([frame("a", 0, 0), frame("b", 360, 0)], 1, 20)].sort()).toEqual(["a", "b"])
	})
})
