import { TestDevice } from "@effect/ui-native/testing"
import { Router, RouterStack } from "effect/ui"
import { Locator, Play, TestHost } from "effect/ui/testing"
import { Effect, Layer } from "effect"
import { describe, expect, it } from "vitest"
import { AgentStudioNative } from "../../src/templates/agent-studio/native/App.ts"
import { StudioRoute } from "../../src/templates/agent-studio/routes.ts"
import { SampleLatency } from "../../src/templates/shared/sample.ts"
import { headedBar } from "./native.ts"

// Routines on a phone: the list, one routine with Run now and its runs, a new one from a sheet, and
// a teammate's routine that only its owner changes.

const layers = Layer.mergeAll(TestHost.layer(), TestDevice.layer("ios"), RouterStack.layer({ routes: StudioRoute }), Layer.succeed(SampleLatency, 0))
const press = { x: 0, y: 0 }
const run = (effect: Effect.Effect<void, unknown, Layer.Success<typeof layers> | import("effect").Scope.Scope>) =>
	effect.pipe(Effect.scoped, Effect.provide(layers), (e) => e as Effect.Effect<void, unknown>, Effect.runPromise)

describe("routines on native", () => {
	it("opens a routine, runs it now, and the run lists first", () =>
		run(Effect.gen(function* () {
			yield* (yield* Router.Router).navigate("/routines")
			const play = yield* Play.make(AgentStudioNative, RouterStack.props(StudioRoute))
			yield* play.expect(Locator.text("Weekdays at 09:00 UTC · fieldwork/web")).toExist()
			yield* play.fire(Locator.testId("routine-row-routine-checks"), "press", press)
			yield* play.expect(Locator.text("Checks fail", { exact: false })).toExist()
			yield* play.fire(Locator.testId("routine-run"), "press", press)
			yield* play.expect(Locator.text("Finished · Run now")).toExist()
		})))

	it("makes a routine from the sheet, refusing a schedule that runs too often", () =>
		run(Effect.gen(function* () {
			yield* (yield* Router.Router).navigate("/routines")
			const play = yield* Play.make(AgentStudioNative, RouterStack.props(StudioRoute))
			yield* play.fire(Locator.testId("routine-new"), "press", press)
			yield* play.fire(Locator.testId("routine-name"), "input", { value: "Nightly audit" })
			yield* play.fire(Locator.testId("routine-prompt"), "input", { value: "Run the audit and report what changed." })
			yield* play.fire(Locator.testId("routine-cron"), "input", { value: "* * * * *" })
			yield* play.expect(Locator.text("It can run at most once every 2 minutes.")).toExist()
			yield* play.fire(Locator.testId("routine-cron"), "input", { value: "0 2 * * *" })
			yield* play.fire(Locator.testId("routine-save"), "press", press)
			yield* play.expect(Locator.testId("routine-save")).toBeAbsent()
			yield* play.expect(Locator.text("Every day at 02:00 UTC · fieldwork/web")).toExist()
		})))

	it("says on a workspace which routine started it, and opens that routine", () =>
		run(Effect.gen(function* () {
			yield* (yield* Router.Router).navigate("/w/morning-triage")
			const play = yield* Play.make(AgentStudioNative, RouterStack.props(StudioRoute))
			yield* play.expect(Locator.text("Started by routine Morning triage, on its schedule")).toExist()
			yield* play.fire(Locator.testId("started-by-routine"), "press", press)
			yield* play.expect(Locator.text("Weekdays at 09:00 UTC")).toExist()
		})))

	it("shows a teammate's routine read-only: no Run now, Edit or Delete", () =>
		run(Effect.gen(function* () {
			yield* (yield* Router.Router).navigate("/routines?routine=routine-deps")
			const play = yield* Play.make(AgentStudioNative, RouterStack.props(StudioRoute))
			yield* play.expect(Locator.text("Only Mei Tan changes this routine. It runs as them.")).toExist()
			yield* play.expect(Locator.text("Off after 3 refused runs in a row.")).toExist()
			yield* play.expect(Locator.testId("routine-run")).toBeAbsent()
			yield* play.expect(Locator.testId("routine-delete")).toBeAbsent()
			yield* play.expect(Locator.testId("bar-edit")).toBeAbsent()
		})))

	it("puts Edit in the bar over the reader's own routine, and it opens the sheet", () =>
		run(Effect.gen(function* () {
			yield* (yield* Router.Router).navigate("/routines")
			const play = yield* Play.make(AgentStudioNative, RouterStack.props(StudioRoute))
			// the list has no Edit; the app's own New workspace holds the bar
			yield* play.expect(Locator.testId("new-workspace")).toExist()
			yield* play.fire(Locator.testId("routine-row-routine-checks"), "press", press)
			// Edit takes the bar's end, in place of New workspace
			yield* play.expect(Locator.testId("new-workspace")).toBeAbsent()
			yield* play.fire(Locator.testId("bar-edit"), "press", press)
			yield* play.expect(Locator.text("Edit routine")).toExist()
		})))

	it("keeps a routine's name out of the bar until its own title scrolls under it", () =>
		run(Effect.gen(function* () {
			yield* (yield* Router.Router).navigate("/routines")
			const play = yield* Play.make(AgentStudioNative, RouterStack.props(StudioRoute))
			yield* play.fire(Locator.testId("routine-row-routine-checks"), "press", press)
			yield* play.expect(Locator.testId("routine-on")).toExist()
			const bar = headedBar(play.root)
			expect(bar?.title).toBe("Fix failing checks")
			expect(bar?.past).toBeGreaterThan(30)
		})))
})
