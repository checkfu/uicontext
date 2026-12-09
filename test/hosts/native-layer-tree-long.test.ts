import { TestDevice } from "@effect/ui-native/testing"
import { Locator, Play, TestHost } from "effect/ui/testing"
import { Effect, Layer } from "effect"
import { describe, expect, it } from "vitest"
import type { Shape } from "../../src/canvas/Scene.ts"
import { LayerTree } from "../../src/native/canvas/LayerTree.ts"

// The layers panel on a phone with 2,000 layers: it builds the rows near the view, scrolls to the
// one layer selected, and builds the rows a scroll reaches.

const shapes: ReadonlyArray<Shape> = Array.from({ length: 2000 }, (_, i) => ({ id: `l-${i}`, kind: "rect", name: `Layer ${i}`, parent: null, x: i, y: 0, w: 10, h: 10 }))
const list = Locator.make("layers", (root) => Locator.elements(root).filter((n) => n.tag === "scroll" && n.props?.accessibilityLabel === "Layers"))
const rows = (root: Locator.Node) => Locator.elements(root).filter((n) => String(n.props?.testID ?? "").match(/^layer-l-\d+$/u) !== null)
const layers = Layer.mergeAll(TestHost.layer(), TestDevice.layer("ios"))

describe("the layers panel on native, 2,000 layers", () => {
	it("builds the rows near the view and the selected layer's", () =>
		Effect.gen(function* () {
			const play = yield* Play.make(LayerTree, { label: "Layers", shapes, selection: ["l-500"] })
			yield* play.expect(list).toExist()
			yield* play.fire(list, "layout", { layout: { x: 0, y: 0, width: 390, height: 480 } })
			yield* play.fire(list, "contentSizeChange", { width: 390, height: 2000 * 44 })
			// drawn whole, the panel held 2,000 rows
			expect(rows(play.root.get(list)).length).toBeLessThan(80)
			// front-most first: layer 500 is row 1,500
			yield* play.expect(Locator.testId("layer-l-500")).toExist()
			// a drag down, then back to the top
			const at = (y: number) => play.fire(list, "scroll", { x: 0, y, width: 390, height: 480, contentWidth: 390, contentHeight: 2000 * 44 })
			yield* play.fire(list, "scrollBeginDrag", {})
			yield* at(20_000)
			yield* at(0)
			yield* play.expect(Locator.testId("layer-l-1999")).toExist()
			expect(rows(play.root.get(list)).length).toBeLessThan(80)
		}).pipe(Effect.scoped, Effect.provide(layers), (effect) => effect as Effect.Effect<void, unknown>, Effect.runPromise))
})
