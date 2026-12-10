import { TestDevice } from "@effect/ui-native/testing"
import { Router, RouterStack } from "effect/ui"
import { Locator, Play, TestHost } from "effect/ui/testing"
import { Effect, Layer } from "effect"
import { describe, expect, it } from "vitest"
import { IssueTrackerNative } from "../../src/templates/issue-tracker/native/App.ts"
import { IssueTrackerRoute } from "../../src/templates/issue-tracker/routes.ts"
import { SampleLatency } from "../../src/templates/shared/sample.ts"
import { headedBar } from "./native.ts"

// A cycle, a project, a release or a customer heads itself: the bar names it only once that title
// scrolls under, in place of the list it came from, in a bar that keeps only what acts on the record.

const layers = Layer.mergeAll(TestHost.layer(), TestDevice.layer("ios"), RouterStack.layer({ routes: IssueTrackerRoute }), Layer.succeed(SampleLatency, 0))
const run = (effect: Effect.Effect<void, unknown, Layer.Success<typeof layers> | import("effect").Scope.Scope>) =>
	effect.pipe(Effect.scoped, Effect.provide(layers), (e) => e as Effect.Effect<void, unknown>, Effect.runPromise)

describe("issue tracking records that head themselves on native", () => {
	for (const [path, name] of [["/cycles/c25", "Cycle 25"], ["/projects/onboarding", "Self-serve signup"], ["/releases/web-2-5", "Web 2.5"], ["/customers/halden", "Halden Freight"]] as const)
		it(`names ${name} in the bar once the heading scrolls under it`, () =>
			run(Effect.gen(function* () {
				yield* (yield* Router.Router).navigate(path)
				const play = yield* Play.make(IssueTrackerNative, RouterStack.props(IssueTrackerRoute))
				yield* play.expect(Locator.text(name)).toExist()
				const bar = headedBar(play.root)
				expect(bar?.title).toBe(name)
				expect(bar?.past).toBeGreaterThan(30)
				// the bar keeps what acts on the record, so the name has room
				yield* play.expect(Locator.testId("search-issues")).toBeAbsent()
				yield* play.expect(Locator.testId("new-issue")).toBeAbsent()
			})))
})
