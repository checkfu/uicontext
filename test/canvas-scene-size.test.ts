import { describe, expect, it } from "vitest"
import { applyChanges, type Shape } from "../src/canvas/Scene.ts"

// A design file with 1,000 layers, a quarter of them groups nested six deep: every change to it
// (a nudge, a drag step) fits the groups again. That must grow with the page, not with groups ×
// layers. Each check times a page ten times larger than another: linear work costs about ten
// times more, square work about a hundred.

/** `screens` frames, each a chain of six groups holding a card, a dot and a label. */
const scene = (screens: number): ReadonlyArray<Shape> =>
	Array.from({ length: screens }, (_, n): ReadonlyArray<Shape> => {
		const frame = `s${n}`
		const out: Array<Shape> = [{ id: frame, kind: "frame", name: "Screen", x: n * 400, y: 0, w: 360, h: 760 }]
		let parent = frame
		for (let d = 0; d < 6; d++) {
			const group = `${frame}-g${d}`
			out.push({ id: group, kind: "group", name: "Row", parent, x: 0, y: 0, w: 1, h: 1 })
			out.push(
				{ id: `${group}-a`, kind: "rect", name: "Card", parent: group, x: n * 400 + 16 + d, y: 24 + d * 120, w: 320 - d * 2, h: 104 },
				{ id: `${group}-b`, kind: "ellipse", name: "Dot", parent: group, x: n * 400 + 32 + d, y: 52 + d * 120, w: 48, h: 48 },
				{ id: `${group}-c`, kind: "text", name: "Label", parent: group, x: n * 400 + 96 + d, y: 64 + d * 120, w: 200, h: 24, text: "Habit" },
			)
			parent = group
		}
		return out
	}).flat()

/** The fastest of a few runs: a busy machine slows some runs, never speeds one up. */
const cost = (run: () => unknown) => {
	run()
	let best = Number.POSITIVE_INFINITY
	for (let i = 0; i < 5; i++) {
		const start = performance.now()
		run()
		best = Math.min(best, performance.now() - start)
	}
	return best
}

const nudge = (shapes: ReadonlyArray<Shape>) => applyChanges(shapes, [{ _tag: "Patch", patches: [{ id: "s0-g5-a", patch: { x: 30 } }] }])

describe("a 1,000-layer page", () => {
	it("fits its groups around a moved layer", () => {
		const moved = nudge(scene(40))
		expect(moved).toHaveLength(1_000)
		// the innermost group follows its card, and every group around it
		const group = moved.find((s) => s.id === "s0-g5")!
		expect(group.x).toBe(30)
		expect(moved.find((s) => s.id === "s0-g0")!.x).toBe(16)
		expect(moved.find((s) => s.id === "s0-g4")!.x).toBe(20)
	})

	it("fits groups in time that grows with the page", () => {
		const small = scene(4)
		const large = scene(40)
		expect(cost(() => nudge(large)) / Math.max(cost(() => nudge(small)), 0.02)).toBeLessThan(40)
	})
})
