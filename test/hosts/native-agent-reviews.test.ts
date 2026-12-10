import { TestDevice } from "@effect/ui-native/testing"
import { Router, RouterStack } from "effect/ui"
import { Locator, Play, TestHost } from "effect/ui/testing"
import { Effect, Layer } from "effect"
import { describe, it } from "vitest"
import { AgentStudioNative } from "../../src/templates/agent-studio/native/App.ts"
import { StudioRoute } from "../../src/templates/agent-studio/routes.ts"
import { SampleLatency } from "../../src/templates/shared/sample.ts"
import { role } from "./native.ts"

// Reviews on a phone: a teammate's pull request waits on you, yours list under Opened by you, and a
// tap opens the workspace on its changes.

const layers = Layer.mergeAll(TestHost.layer(), TestDevice.layer("ios"), RouterStack.layer({ routes: StudioRoute }), Layer.succeed(SampleLatency, 0))
const press = { x: 0, y: 0 }
const run = (effect: Effect.Effect<void, unknown, Layer.Success<typeof layers> | import("effect").Scope.Scope>) =>
	effect.pipe(Effect.scoped, Effect.provide(layers), (e) => e as Effect.Effect<void, unknown>, Effect.runPromise)

describe("reviews on native", () => {
	it("lists what waits on you, then what you opened", () =>
		run(Effect.gen(function* () {
			yield* (yield* Router.Router).navigate("/reviews")
			const play = yield* Play.make(AgentStudioNative, RouterStack.props(StudioRoute))
			yield* play.expect(Locator.text("Keep the invoice status filter in the link")).toExist()
			yield* play.expect(Locator.text("Paginate the invoices table")).toBeAbsent()
			yield* play.fire(role("button", { name: "Opened by you 2" }), "press", press)
			yield* play.expect(Locator.text("Paginate the invoices table")).toExist()
			yield* play.expect(Locator.text("Retry webhook deliveries with backoff")).toExist()
			yield* play.expect(Locator.text("Keep the invoice status filter in the link")).toBeAbsent()
		})))

	it("opens a pull request's workspace on its changes", () =>
		run(Effect.gen(function* () {
			yield* (yield* Router.Router).navigate("/reviews")
			const play = yield* Play.make(AgentStudioNative, RouterStack.props(StudioRoute))
			yield* play.fire(Locator.testId("queue-invoice-filters-link"), "press", press)
			yield* play.expect(Locator.text("src/invoices/InvoiceFilters.tsx")).toExist()
		})))

	it("opens a pull request's checks on its overview: reviewers, checks and the branch", () =>
		run(Effect.gen(function* () {
			yield* (yield* Router.Router).navigate("/w/invoice-filters-link?pane=checks")
			const play = yield* Play.make(AgentStudioNative, RouterStack.props(StudioRoute))
			yield* play.expect(Locator.testId("pull-request-overview")).toExist()
			yield* play.expect(Locator.text("Rohan Mehta")).toExist()
			yield* play.expect(Locator.text("Running")).toExist()
			yield* play.expect(Locator.text("Merges cleanly")).toExist()
		})))

	it("switches a change between its files and the commits that made them", () =>
		run(Effect.gen(function* () {
			yield* (yield* Router.Router).navigate("/w/invoices-paging?pane=changes")
			const play = yield* Play.make(AgentStudioNative, RouterStack.props(StudioRoute))
			yield* play.expect(Locator.testId("changes-toolbar")).toExist()
			yield* play.expect(Locator.text("The files are at turn 1.")).toBeAbsent()
			yield* play.fire(role("button", { name: "Commits 1" }), "press", press)
			yield* play.expect(Locator.text("The files are at turn 1.")).toExist()
		})))

	it("links an issue from the connected tracker to a pull request, then unlinks it", () =>
		run(Effect.gen(function* () {
			yield* (yield* Router.Router).navigate("/w/invoices-paging?pane=checks")
			const play = yield* Play.make(AgentStudioNative, RouterStack.props(StudioRoute))
			yield* play.expect(Locator.text("No linked issue")).toExist()
			yield* play.fire(role("button", { name: "Link issue" }), "press", press)
			yield* play.fire(Locator.text("FW-436 Invoices table is slow past a few hundred rows"), "press", press)
			yield* play.expect(Locator.text("FW-436")).toExist()
			yield* play.fire(Locator.testId("unlink-issue"), "press", press)
			yield* play.expect(Locator.text("No linked issue")).toExist()
		})))
})
