import { describe, expect, it } from "vitest"
import { stickyHeight, stickyTextHeight } from "../src/canvas/Sketch.ts"

describe("a note's text", () => {
	const note = { w: 180, font: { family: "x", size: 18, weight: 400, lineHeight: 1.35, letterSpacing: 0, align: "center" as const } }

	it("runs as tall as its wrapped lines, and the note stays square until it overflows", () => {
		expect(stickyTextHeight(note, "Short")).toBeCloseTo(24.3)
		expect(stickyTextHeight(note, "one\ntwo\nthree")).toBeCloseTo(72.9)
		expect(stickyHeight(note, "Short")).toBe(180)
		expect(stickyHeight(note, "a\n".repeat(10))).toBe(Math.ceil(11 * 24.3 + 40))
	})
})
