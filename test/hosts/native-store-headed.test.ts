import { TestDevice } from "@effect/ui-native/testing"
import { Router, RouterStack } from "effect/ui"
import { Locator, Play, TestHost } from "effect/ui/testing"
import { Effect, Layer } from "effect"
import { describe, expect, it } from "vitest"
import { StorefrontNative } from "../../src/templates/storefront/native/App.ts"
import { StoreRoute } from "../../src/templates/storefront/routes.ts"
import { SampleLatency } from "../../src/templates/shared/sample.ts"
import { Store } from "../../src/templates/storefront/services/Store.ts"
import { headedBar } from "./native.ts"

// A product and an order head themselves: the bar names them only once that title scrolls under.

const layers = Layer.mergeAll(TestHost.layer(), TestDevice.layer("ios"), RouterStack.layer({ routes: StoreRoute }), Layer.succeed(SampleLatency, 0))
const run = (effect: Effect.Effect<void, unknown, Layer.Success<typeof layers> | import("effect").Scope.Scope>) =>
	effect.pipe(Effect.scoped, Effect.provide(layers), (e) => e as Effect.Effect<void, unknown>, Effect.runPromise)

/** The shopper's first order, as the sample store starts. */
const mine = await Effect.gen(function* () {
	return (yield* (yield* Store).myOrders)[0]!
}).pipe(Effect.provide(Store.sample.pipe(Layer.provide(Layer.succeed(SampleLatency, 0)))), Effect.runPromise)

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

	it("names the shopper's own order by its number in the bar once that scrolls under it", () =>
		run(Effect.gen(function* () {
			yield* (yield* Router.Router).navigate(`/account/orders/${mine.id}`)
			const play = yield* Play.make(StorefrontNative, RouterStack.props(StoreRoute))
			yield* play.expect(Locator.text(`Order ${mine.number}`)).toExist()
			const bar = headedBar(play.root)
			expect(bar?.title).toBe(`Order ${mine.number}`)
			expect(bar?.past).toBeGreaterThan(30)
		})))
})
