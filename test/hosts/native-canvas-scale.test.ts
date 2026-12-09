import { Locator, Play } from "effect/ui/testing"
import { Effect } from "effect"
import { describe, expect, it } from "vitest"
import { CanvasViewport } from "../../src/native/canvas/Viewport.ts"
import { hugeFile } from "../../src/templates/design-tool/services/huge.ts"
import { run } from "./native.ts"

// A 1,000-layer page on a phone: the canvas builds the layers on or near the screen, so a pan or a
// zoom doesn't rebuild every layer of the page.

const shapes = hugeFile.pages[0]!.shapes
const built = (root: Parameters<typeof Locator.elements>[0]) =>
	Locator.elements(root).filter((n) => typeof n.props?.testID === "string" && n.props.testID.startsWith("shape-")).length

describe("canvas on native at scale", () => {
	it("builds only the layers near the screen", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(CanvasViewport, { label: "Screens", shapes, selection: [], tool: "select", reveal: "hs-0" })
				yield* play.fire(Locator.testId("canvas"), "layout", { layout: { x: 0, y: 0, width: 390, height: 700 } })
				yield* play.expect(Locator.testId("shape-hs-0-g0-card")).toExist()
				yield* play.expect(Locator.testId("shape-hs-39")).toBeAbsent()
				expect(shapes).toHaveLength(1_000)
				expect(built(play.root.container)).toBeLessThan(150)
			}),
		))
})
