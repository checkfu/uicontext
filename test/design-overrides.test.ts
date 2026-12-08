import { describe, expect, it } from "vitest"
import { applyChanges, create, remove, reparent, type Shape } from "../src/canvas/Scene.ts"
import { followMains, instanceShapes, overridesOf, resetOverride } from "../src/templates/design-tool/components/instances.ts"

const main: Shape = { id: "m", kind: "component", name: "Button", parent: null, x: 0, y: 0, w: 120, h: 40, radius: 8, fills: [{ id: "mf", color: "#3366FF" }] }
const label: Shape = { id: "m:l", kind: "text", name: "Label", parent: "m", x: 12, y: 10, w: 96, h: 20, text: "Go", fills: [{ id: "lf", color: "#FFFFFF" }] }
const scene = [main, label, ...instanceShapes([main, label], "m", "i", 200, 0, null, { Label: "Buy" })]

describe("instance overrides", () => {
	it("knows which fields an instance changed from its main", () => {
		const i = scene.find((s) => s.id === "i")!
		expect(overridesOf(scene, i)).toEqual([])
		expect(overridesOf(scene, scene.find((s) => s.id === "i:l")!)).toEqual(["text"])
	})

	it("follows its main's edits, keeping its overrides", () => {
		const edited = applyChanges(scene, [{ _tag: "Patch", patches: [{ id: "m", patch: { radius: 20 } }, { id: "m:l", patch: { text: "Next", fills: [{ id: "lf", color: "#000000" }] } }] }])
		const after = applyChanges(edited, followMains(scene, edited, edited))
		expect(after.find((s) => s.id === "i")!.radius).toBe(20)
		const copy = after.find((s) => s.id === "i:l")!
		expect(copy.text).toBe("Buy")
		expect(copy.fills![0]!.color).toBe("#000000")
	})

	it("resets one field to its main's", () => {
		const recolored = applyChanges(scene, [{ _tag: "Patch", patches: [{ id: "i", patch: { fills: [{ id: "x", color: "#E03131" }], radius: 2 } }] }])
		const i = recolored.find((s) => s.id === "i")!
		expect(overridesOf(recolored, i)).toEqual(["fills", "radius"])
		const reset = applyChanges(recolored, resetOverride(recolored, [i], "fills"))
		expect(overridesOf(reset, reset.find((s) => s.id === "i")!)).toEqual(["radius"])
	})

	it("follows layers added to and removed from its main, stacked as in the main", () => {
		const icon: Shape = { id: "n-1", kind: "ellipse", name: "Icon", parent: "m", x: 4, y: 12, w: 16, h: 16 }
		const added = applyChanges(scene, [create([icon]), reparent(["n-1"], "m", "m:l")])
		const grown = applyChanges(added, followMains(scene, added, added))
		expect(grown.find((s) => s.id === "i:n-1")).toMatchObject({ parent: "i", x: 204, y: 12 })
		expect(grown.filter((s) => s.parent === "i").map((s) => s.id)).toEqual(["i:n-1", "i:l"])
		// the label's override stays; removing the main's label removes the copy
		const cut = applyChanges(grown, [remove(["m:l"])])
		const after = applyChanges(cut, followMains(grown, cut, cut))
		expect(after.filter((s) => s.parent === "i").map((s) => s.id)).toEqual(["i:n-1"])
	})
})
