import { TestDevice } from "@effect/ui-native/testing"
import { RouterStack } from "effect/ui"
import { Locator, Play, TestHost } from "effect/ui/testing"
import { Effect, Layer, type Scope } from "effect"
import { describe, expect, it } from "vitest"
import { layerFacts } from "../../src/templates/design-tool/domain/Design.ts"
import { DesignToolNative } from "../../src/templates/design-tool/native/App.ts"
import { DesignRoute } from "../../src/templates/design-tool/routes.ts"
import { seedFile } from "../../src/templates/design-tool/services/seed.ts"
import { SampleLatency } from "../../src/templates/shared/sample.ts"
import { role } from "./native.ts"

// The data and canvas templates on a phone, driven as a person would: the screens over the browser's
// routes, queries and sample services, on a native stack.

const fast = Layer.succeed(SampleLatency, 0)

const layers = (routes: Parameters<typeof RouterStack.layer>[0]) => Layer.mergeAll(TestHost.layer(), TestDevice.layer("ios"), RouterStack.layer(routes), fast)

const run = <A, E>(effect: Effect.Effect<A, E, Scope.Scope | Layer.Success<ReturnType<typeof layers>>>, routes: Parameters<typeof RouterStack.layer>[0]) =>
	effect.pipe(Effect.scoped, Effect.provide(layers(routes)), Effect.runPromise)

const press = { x: 0, y: 0 }

describe("design tool on a phone", () => {
	it("opens a page from the drawer, picks a layer from the list, and reads its properties", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(DesignToolNative, RouterStack.props(DesignRoute))
				yield* play.expect(role("heading", { name: "Cover" })).toExist()
				yield* play.fire(role("button", { name: "Show navigation" }), "press", press)
				yield* play.fire(role("link", { name: /^Flows/u }), "press", press)
				yield* play.expect(role("heading", { name: "Flows" })).toExist()
				yield* play.fire(role("button", { name: "Layers" }), "press", press)
				yield* play.fire(role("button", { name: "Title, Text" }), "press", press)
				yield* play.expect(Locator.text("Title")).toExist()
				yield* play.fire(role("button", { name: "Inspect" }), "press", press)
				yield* play.expect(role("heading", { name: "Position" })).toExist()
				yield* play.expect(Locator.text("Small steps,\nevery day")).toExist()
				yield* play.expect(Locator.text("Inter 700")).toExist()
			}),
			{ routes: DesignRoute },
		))

	it("zooms with the bar and selects a layer with a tap", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(DesignToolNative, RouterStack.props(DesignRoute))
				yield* play.expect(role("heading", { name: "Cover" })).toExist()
				const cover = seedFile.pages[0]!.shapes.find((s) => s.parent === undefined || s.parent === null)!
				const zoom = () => Locator.textOf(Locator.testId("zoom").all(play.root.container)[0]!)
				const before = zoom()
				yield* play.fire(role("button", { name: "Zoom in" }), "press", press)
				expect(parseInt(zoom())).toBeGreaterThan(parseInt(before))
				// a drag moves the page under the finger
				const left = () => (Locator.testId(`layer-${cover.id}`).all(play.root.container)[0]!.props?.["left"] as number)
				const x0 = left()
				const gesture = { x0: 100, y0: 100, moveX: 140, moveY: 100, dx: 40, dy: 0, vx: 0, vy: 0, numberActiveTouches: 1 }
				yield* play.fire(Locator.testId("design-pan"), "panStart", gesture)
				yield* play.fire(Locator.testId("design-pan"), "pan", gesture)
				yield* play.fire(Locator.testId("design-pan"), "panEnd", gesture)
				expect(left()).toBeCloseTo(x0 + 40)
				yield* play.fire(role("button", { name: "Fit" }), "press", press)
				yield* play.expect(Locator.text(before)).toExist()
				yield* play.fire(Locator.testId(`layer-${cover.id}`), "press", press)
				yield* play.expect(role("button", { name: "Inspect" })).toExist()
				yield* play.fire(role("button", { name: "Deselect" }), "press", press)
				yield* play.expect(role("button", { name: "Inspect" })).toBeAbsent()
			}),
			{ routes: DesignRoute },
		))

	it("reads a layer's comments and replies", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(DesignToolNative, RouterStack.props(DesignRoute))
				yield* play.fire(role("button", { name: "Show navigation" }), "press", press)
				yield* play.fire(role("link", { name: /^Flows/u }), "press", press)
				yield* play.fire(role("button", { name: "Comment by Tom Okafor: Copy approved ✓" }), "press", press)
				yield* play.fire(role("button", { name: /^Comments \d/u }), "press", press)
				yield* play.expect(Locator.text("Copy approved ✓")).toExist()
				yield* play.fire(Locator.testId("comment-field"), "input", { value: "Shipping this copy." })
				yield* play.fire(Locator.testId("send-comment"), "press", press)
				yield* play.expect(Locator.text("Shipping this copy.")).toExist()
			}),
			{ routes: DesignRoute },
		))

	it("lists a text layer's properties, relative to its frame", () => {
		const flows = seedFile.pages.find((p) => p.id === "flows")!.shapes
		const title = flows.find((s) => s.id === "welcome-title")!
		const frame = flows.find((s) => s.id === "welcome")!
		const facts = layerFacts(title, frame)
		expect(facts.map((s) => s.title)).toEqual(["Position", "Layout", "Appearance", "Text color", "Text"])
		expect(facts[0]!.facts).toEqual([{ term: "X", value: "32" }, { term: "Y", value: "470" }])
		expect(facts.at(-1)!.facts[0]).toEqual({ term: "Content", value: "Small steps,\nevery day" })
	})
})
