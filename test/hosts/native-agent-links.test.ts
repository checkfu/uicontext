import { TestDevice } from "@effect/ui-native/testing"
import { Router, RouterStack } from "effect/ui"
import { Locator, Play, TestHost } from "effect/ui/testing"
import { Effect, Layer } from "effect"
import { describe, expect, it } from "vitest"
import { AgentStudioNative } from "../../src/templates/agent-studio/native/App.ts"
import { linkPath, StudioRoute } from "../../src/templates/agent-studio/routes.ts"
import { SampleLatency } from "../../src/templates/shared/sample.ts"
import { role } from "./native.ts"

// Links on a phone: a studio link opens the app at its place, a workspace with its pane over the list,
// and a pull request's number opens it on its host.

const layers = Layer.mergeAll(TestHost.layer(), TestDevice.layer("ios"), RouterStack.layer({ routes: StudioRoute }), Layer.succeed(SampleLatency, 0))
const press = { x: 0, y: 0 }
const run = (effect: Effect.Effect<void, unknown, Layer.Success<typeof layers> | import("effect").Scope.Scope>) =>
	effect.pipe(Effect.scoped, Effect.provide(layers), (e) => e as Effect.Effect<void, unknown>, Effect.runPromise)

describe("links on native", () => {
	it("reads a studio link by its scheme or its web address, and nothing else", () => {
		expect(linkPath("studio://w/w1?pane=checks")).toBe("/w/w1?pane=checks")
		expect(linkPath("https://studio.example/reviews#top")).toBe("/reviews")
		expect(linkPath("https://elsewhere.example/reviews")).toBeNull()
	})

	it("opens the place a link names, and a workspace over the list", () =>
		run(Effect.gen(function* () {
			const device = yield* TestDevice.TestDevice
			const play = yield* Play.make(AgentStudioNative, RouterStack.props(StudioRoute))
			yield* play.expect(Locator.text("Paginate the invoices table")).toExist()
			device.receiveURL("https://studio.example/usage")
			yield* play.expect(Locator.text("By repository")).toExist()
			device.receiveURL("studio://w/invoices-paging?pane=checks")
			yield* play.expect(Locator.testId("pull-request-overview")).toExist()
			const router = yield* Router.Router
			expect(router.location().index).toBe(1)
		})))

	it("opens a pull request on its host from its number", () =>
		run(Effect.gen(function* () {
			const device = yield* TestDevice.TestDevice
			yield* (yield* Router.Router).navigate("/w/invoices-paging?pane=checks")
			const play = yield* Play.make(AgentStudioNative, RouterStack.props(StudioRoute))
			yield* play.fire(role("link", { name: "#512" }), "press", press)
			expect(device.log().some((e) => e._tag === "OpenURL" && e.url === "https://fieldwork.dev/fieldwork/web/pull/512")).toBe(true)
		})))
})
