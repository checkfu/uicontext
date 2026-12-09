import { describe, expect, it } from "vitest"
import type { Shape } from "../src/canvas/Scene.ts"
import { changesBetween, marksOn, outermost, tally } from "../src/templates/design-tool/domain/Compare.ts"

const shape = (id: string, more: Partial<Shape> = {}): Shape => ({ id, kind: "rect", name: id, x: 0, y: 0, w: 10, h: 10, ...more })

describe("compare versions", () => {
	const before = [shape("f", { kind: "frame" }), shape("a", { parent: "f" }), shape("b", { parent: "f" }), shape("gone", { kind: "frame" }), shape("gone-child", { parent: "gone" })]
	const after = [shape("f", { kind: "frame" }), shape("a", { parent: "f", x: 4, fills: [{ id: "p", color: "#000" }] }), shape("b", { parent: "f" }), shape("new", { parent: "f", name: "Badge" })]

	it("says which layers are new, changed or gone, and what changed", () => {
		const changes = outermost(changesBetween(before, after), before, after)
		expect(changes).toEqual([
			{ id: "a", name: "a", mark: "changed", text: "Moved and recolored" },
			{ id: "new", name: "Badge", mark: "added", text: "Added" },
			{ id: "gone", name: "gone", mark: "removed", text: "Removed" },
		])
		expect(tally(changes)).toBe("1 new · 1 changed · 1 gone")
		expect(tally([])).toBe("No changes")
	})

	it("outlines what each side has", () => {
		const changes = outermost(changesBetween(before, after), before, after)
		expect(marksOn(changes, "before").map((m) => m.id)).toEqual(["a", "gone"])
		expect(marksOn(changes, "after").map((m) => m.id)).toEqual(["a", "new"])
	})
})
