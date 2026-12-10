import { TestDevice } from "@effect/ui-native/testing"
import { Router, RouterStack } from "effect/ui"
import { Locator, Play, TestHost } from "effect/ui/testing"
import { Effect, Layer } from "effect"
import { describe, it } from "vitest"
import { AgentStudioNative } from "../../src/templates/agent-studio/native/App.ts"
import { StudioRoute } from "../../src/templates/agent-studio/routes.ts"
import { SampleLatency } from "../../src/templates/shared/sample.ts"
import { role } from "./native.ts"

// Connected apps and people on a phone: each app's row says where it stands, a stopped one reconnects
// from its row, and a tap opens what it may do and where; each repository lists its people.

const layers = Layer.mergeAll(TestHost.layer(), TestDevice.layer("ios"), RouterStack.layer({ routes: StudioRoute }), Layer.succeed(SampleLatency, 0))
const press = { x: 0, y: 0 }
const run = (effect: Effect.Effect<void, unknown, Layer.Success<typeof layers> | import("effect").Scope.Scope>) =>
	effect.pipe(Effect.scoped, Effect.provide(layers), (e) => e as Effect.Effect<void, unknown>, Effect.runPromise)

describe("connected apps on native", () => {
	it("reconnects a stopped app from its row", () =>
		run(Effect.gen(function* () {
			yield* (yield* Router.Router).navigate("/settings")
			const play = yield* Play.make(AgentStudioNative, RouterStack.props(StudioRoute))
			yield* play.expect(Locator.text("Stopped answering")).toExist()
			yield* play.fire(Locator.testId("connection-docs"), "press", press)
			yield* play.expect(Locator.text("Stopped answering")).toBeAbsent()
			yield* play.expect(Locator.testId("connection-docs")).toBeAbsent()
		})))

	it("opens an app's detail: what it may do, why it stopped, and the repositories that use it", () =>
		run(Effect.gen(function* () {
			yield* (yield* Router.Router).navigate("/settings")
			const play = yield* Play.make(AgentStudioNative, RouterStack.props(StudioRoute))
			yield* play.fire(Locator.testId("app-designs"), "press", press)
			yield* play.expect(Locator.text("Its sign-in expired on Nov 27. Reconnect to sign in again.")).toExist()
			yield* play.expect(Locator.text("Export images")).toExist()
			yield* play.fire(role("checkbox", { name: "fieldwork/api" }), "press", press)
			yield* play.expect(role("checkbox", { name: "fieldwork/api", checked: false })).toExist()
			yield* play.fire(Locator.testId("reconnect-designs"), "press", press)
			yield* play.expect(Locator.text("Its sign-in expired on Nov 27. Reconnect to sign in again.")).toBeAbsent()
			yield* play.expect(Locator.testId("disconnect-designs")).toExist()
		})))

	it("lists each repository's people; an owner removes someone, a member only reads", () =>
		run(Effect.gen(function* () {
			yield* (yield* Router.Router).navigate("/settings")
			const play = yield* Play.make(AgentStudioNative, RouterStack.props(StudioRoute))
			yield* play.expect(Locator.text("4 people · you’re an owner")).toExist()
			yield* play.expect(Locator.text("3 people · you’re a member")).toExist()
			yield* play.expect(Locator.text("Only owners and admins change who’s here.")).toExist()
			yield* play.fire(Locator.testId("remove-lena"), "press", press)
			yield* play.fire(role("button", { name: "Remove Lena Park" }), "press", press)
			yield* play.expect(Locator.testId("member-lena")).toBeAbsent()
			yield* play.expect(Locator.text("3 people · you’re an owner")).toExist()
			// branch rules: agents keep off release branches; turn them away from the base too
			yield* play.expect(Locator.text("Needs 2 reviews · checks pass · agents keep off")).toExist()
			yield* play.expect(Locator.text("Only owners and admins change branch rules.")).toExist()
			yield* play.fire(Locator.testId("branch-rule-edit-rule-base"), "press", press)
			yield* play.fire(Locator.testId("branch-rule-agents-none"), "press", press)
			yield* play.fire(Locator.testId("branch-rule-save"), "press", press)
			yield* play.expect(Locator.text("Needs 1 review · checks pass · agents keep off")).toExist()
		})))
})
