import { TestDevice } from "@effect/ui-native/testing"
import { Router, RouterStack } from "effect/ui"
import { Locator, Play, TestHost } from "effect/ui/testing"
import { Effect, Layer } from "effect"
import { describe, expect, it } from "vitest"
import { AgentStudioNative } from "../../src/templates/agent-studio/native/App.ts"
import { StudioRoute } from "../../src/templates/agent-studio/routes.ts"
import { SampleLatency } from "../../src/templates/shared/sample.ts"

// A repository's actions on a phone: added in a sheet, made the default, refused when broken, removed.

const layers = Layer.mergeAll(TestHost.layer(), TestDevice.layer("ios"), RouterStack.layer({ routes: StudioRoute }), Layer.succeed(SampleLatency, 0))
const press = { x: 0, y: 0 }

describe("a repository's actions on native", () => {
	it("adds an action, makes it the default, refuses a bad port, and removes it", () =>
		Effect.gen(function* () {
			yield* (yield* Router.Router).navigate("/settings")
			const play = yield* Play.make(AgentStudioNative, RouterStack.props(StudioRoute))
			yield* play.expect(Locator.testId("action-fieldwork/web-dev")).toExist()
			yield* play.fire(Locator.testId("action-add-fieldwork/web"), "press", press)
			yield* play.fire(Locator.testId("action-name"), "input", { value: "storybook" })
			yield* play.fire(Locator.testId("action-command"), "input", { value: "bun run storybook" })
			yield* play.fire(Locator.testId("action-port"), "input", { value: "99999" })
			yield* play.fire(Locator.testId("action-save"), "press", press)
			yield* play.expect(Locator.text("storybook: A port is a number from 1 to 65535, or empty.")).toExist()
			yield* play.fire(Locator.testId("action-port"), "input", { value: "6006" })
			yield* play.fire(Locator.testId("action-default"), "change", { checked: true })
			yield* play.fire(Locator.testId("action-save"), "press", press)
			yield* play.expect(Locator.testId("action-save")).toBeAbsent()
			yield* play.expect(Locator.testId("action-fieldwork/web-storybook")).toExist()
			expect(Locator.textOf(play.root.get(Locator.testId("action-fieldwork/web-storybook")))).toContain("Default")
			expect(Locator.textOf(play.root.get(Locator.testId("action-fieldwork/web-storybook")))).toContain("port 6006")
			yield* play.fire(Locator.testId("action-fieldwork/web-storybook"), "press", press)
			yield* play.fire(Locator.testId("action-remove"), "press", press)
			yield* play.expect(Locator.testId("action-fieldwork/web-storybook")).toBeAbsent()
		}).pipe(Effect.scoped, Effect.provide(layers), (effect) => effect as Effect.Effect<void, unknown>, Effect.runPromise))

	it("shows a member a repository's actions to read, with no editor", () =>
		Effect.gen(function* () {
			yield* (yield* Router.Router).navigate("/settings")
			const play = yield* Play.make(AgentStudioNative, RouterStack.props(StudioRoute))
			yield* play.expect(Locator.testId("action-fieldwork/api-start")).toExist()
			yield* play.expect(Locator.text("Owners and admins change these. You run them from the terminal.")).toExist()
			yield* play.expect(Locator.testId("action-add-fieldwork/api")).toBeAbsent()
			expect(play.root.get(Locator.testId("action-fieldwork/api-start")).props?.["role"]).toBeUndefined()
		}).pipe(Effect.scoped, Effect.provide(layers), (effect) => effect as Effect.Effect<void, unknown>, Effect.runPromise))

	it("sets a repository's permission mode and removes a rule; a member reads them", () =>
		Effect.gen(function* () {
			yield* (yield* Router.Router).navigate("/settings")
			const play = yield* Play.make(AgentStudioNative, RouterStack.props(StudioRoute))
			yield* play.fire(Locator.testId("permission-fieldwork/web-ask"), "press", press)
			yield* play.expect(Locator.make("chosen mode", (root) => Locator.elements(root).filter((n) => n.props?.testID === "permission-fieldwork/web-ask" && String(n.props?.accessibilityLabel ?? "").endsWith(", Chosen")))).toExist()
			yield* play.expect(Locator.text("Always: bun")).toExist()
			yield* play.fire(Locator.testId("rule-remove-fieldwork/web-0"), "press", press)
			yield* play.expect(Locator.testId("rule-remove-fieldwork/web-3")).toBeAbsent()
			// on the API's repository you're a member: the mode reads as a row, with no choices
			yield* play.expect(Locator.testId("permission-fieldwork/api-ask")).toBeAbsent()
			yield* play.expect(Locator.text("Agents may")).toExist()
		}).pipe(Effect.scoped, Effect.provide(layers), (effect) => effect as Effect.Effect<void, unknown>, Effect.runPromise))
})
