import { TestDevice } from "@effect/ui-native/testing"
import { Router, RouterStack } from "effect/ui"
import { Locator, Play, TestHost } from "effect/ui/testing"
import { Effect, Layer } from "effect"
import { describe, expect, it } from "vitest"
import { HelpdeskNative } from "../../src/templates/helpdesk/native/App.ts"
import { HelpdeskRoute } from "../../src/templates/helpdesk/routes.ts"
import { SampleLatency } from "../../src/templates/shared/sample.ts"
import { headedBar } from "./native.ts"

// A customer, an organization or an article heads itself: the bar names it only once that title
// scrolls under, in place of the list it came from.

const layers = Layer.mergeAll(TestHost.layer(), TestDevice.layer("ios"), RouterStack.layer({ routes: HelpdeskRoute }), Layer.succeed(SampleLatency, 0))
const run = (effect: Effect.Effect<void, unknown, Layer.Success<typeof layers> | import("effect").Scope.Scope>) =>
	effect.pipe(Effect.scoped, Effect.provide(layers), (e) => e as Effect.Effect<void, unknown>, Effect.runPromise)

describe("helpdesk records that head themselves on native", () => {
	for (const [path, name] of [["/customers/c1", "Rosa Delgado"], ["/orgs/o1", "Juniper Dental Studio"], ["/articles/a1", "Refunds and duplicate charges"]] as const)
		it(`names ${name} in the bar once the heading scrolls under it`, () =>
			run(Effect.gen(function* () {
				yield* (yield* Router.Router).navigate(path)
				const play = yield* Play.make(HelpdeskNative, RouterStack.props(HelpdeskRoute))
				yield* play.expect(Locator.text(name)).toExist()
				const bar = headedBar(play.root)
				expect(bar?.title).toBe(name)
				expect(bar?.past).toBeGreaterThan(30)
			})))
})
