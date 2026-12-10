import { TestDevice } from "@effect/ui-native/testing"
import { Router, RouterStack } from "effect/ui"
import { Locator, Play, TestHost } from "effect/ui/testing"
import { Effect, Layer } from "effect"
import { describe, expect, it } from "vitest"
import { StorefrontNative } from "../../src/templates/storefront/native/App.ts"
import { StoreRoute } from "../../src/templates/storefront/routes.ts"
import { SampleLatency } from "../../src/templates/shared/sample.ts"
import { headedBar } from "./native.ts"

// A product and an order head themselves: the bar names them only once that title scrolls under.

const layers = Layer.mergeAll(TestHost.layer(), TestDevice.layer("ios"), RouterStack.layer({ routes: StoreRoute }), Layer.succeed(SampleLatency, 0))
const run = (effect: Effect.Effect<void, unknown, Layer.Success<typeof layers> | import("effect").Scope.Scope>) =>
	effect.pipe(Effect.scoped, Effect.provide(layers), (e) => e as Effect.Effect<void, unknown>, Effect.runPromise)

describe("shop records that head themselves on native", () => {
	it("names a product in the bar once its title, under the pictures, scrolls under it", () =>
		run(Effect.gen(function* () {
			yield* (yield* Router.Router).navigate("/products/steel-travel-flask")
			const play = yield* Play.make(StorefrontNative, RouterStack.props(StoreRoute))
			yield* play.expect(Locator.testId("product-gallery")).toExist()
			const bar = headedBar(play.root)
			expect(bar?.title).toBe("Steel Travel Flask")
			// past the pictures, a phone's width tall
			expect(bar?.past).toBeGreaterThan(390)
		})))

	it("names an order by its number in the bar once that scrolls under it", () =>
		run(Effect.gen(function* () {
			yield* (yield* Router.Router).navigate("/admin/orders/o1001")
			const play = yield* Play.make(StorefrontNative, RouterStack.props(StoreRoute))
			yield* play.expect(Locator.testId("admin-order-screen-o1001")).toExist()
			expect(headedBar(play.root)?.title).toBe("#1001")
		})))
})
