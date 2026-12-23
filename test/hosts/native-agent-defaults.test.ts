import { TestDevice } from "@effect/ui-native/testing"
import { Router, RouterStack } from "effect/ui"
import { Locator, Play, TestHost } from "effect/ui/testing"
import { Effect, Layer } from "effect"
import { describe, expect, it } from "vitest"
import { AgentStudioNative } from "../../src/templates/agent-studio/native/App.ts"
import { StudioRoute } from "../../src/templates/agent-studio/routes.ts"
import { SampleLatency } from "../../src/templates/shared/sample.ts"
import type { AgentPickerOptions } from "../../src/native/AgentPicker.ts"
import type { AgentPickerOptions as WebAgentPickerOptions } from "../../src/AgentPicker.ts"
import type { EnvironmentPickerOptions } from "../../src/native/EnvironmentPicker.ts"
import type { EnvironmentPickerOptions as WebEnvironmentPickerOptions } from "../../src/EnvironmentPicker.ts"
import type { SettingCardOptions } from "../../src/native/SettingCard.ts"
import type { SettingCardOptions as WebSettingCardOptions } from "../../src/SettingCard.ts"
import { type Accepts, parity, role } from "./native.ts"

parity<Accepts<AgentPickerOptions<never>, WebAgentPickerOptions<never>>>(true)
parity<Accepts<EnvironmentPickerOptions<never>, WebEnvironmentPickerOptions<never>>>(true)
parity<Accepts<SettingCardOptions<never>, WebSettingCardOptions<never>>>(true)

// Where a new workspace starts, on a phone: your default set in Settings, then New workspace opens on it;
// a routine's effort lists only what its model takes.

const layers = Layer.mergeAll(TestHost.layer(), TestDevice.layer("ios"), RouterStack.layer({ routes: StudioRoute }), Layer.succeed(SampleLatency, 0))
const press = { x: 0, y: 0 }
const radio = (label: string) => Locator.make(`radio ${label}`, (root) => Locator.elements(root).filter((n) => n.props?.role === "radio" && n.props?.accessibilityLabel === label))
const checked = (label: string) => Locator.make(`checked ${label}`, (root) => Locator.elements(root).filter((n) => n.props?.role === "radio" && n.props?.accessibilityLabel === label && (n.props?.accessibilityState as { checked?: boolean } | undefined)?.checked === true))

describe("default agent on native", () => {
	it("sets your default in Settings, and New workspace starts on it", () =>
		Effect.gen(function* () {
			yield* (yield* Router.Router).navigate("/settings")
			const play = yield* Play.make(AgentStudioNative, RouterStack.props(StudioRoute))
			yield* play.expect(Locator.text("Where a new workspace starts")).toExist()
			// the API's is its admins': a member reads it
			expect(Locator.textOf(play.root.get(Locator.testId("default-fieldwork/api")))).toContain("Quill 4 Deep · High effort")
			yield* play.fire(Locator.testId("default-you"), "press", press)
			yield* play.fire(radio("Quill 4 Deep"), "press", press)
			yield* play.fire(radio("Max"), "press", press)
			yield* play.fire(Locator.testId("default-save"), "press", press)
			yield* play.expect(Locator.testId("default-save")).toBeAbsent()
			expect(Locator.textOf(play.root.get(Locator.testId("default-you")))).toContain("Quill 4 Deep · Max effort")
			yield* play.fire(Locator.testId("new-workspace"), "press", press)
			yield* play.expect(checked("Quill 4 Deep")).toExist()
			yield* play.expect(checked("Max")).toExist()
		}).pipe(Effect.scoped, Effect.provide(layers), (effect) => effect as Effect.Effect<void, unknown>, Effect.runPromise))

	it("lists a routine's efforts by its model", () =>
		Effect.gen(function* () {
			yield* (yield* Router.Router).navigate("/routines")
			const play = yield* Play.make(AgentStudioNative, RouterStack.props(StudioRoute))
			yield* play.fire(Locator.testId("routine-new"), "press", press)
			yield* play.fire(radio("Quill 4 Deep"), "press", press)
			yield* play.expect(radio("Extra high")).toExist()
			yield* play.fire(radio("Ember Pro"), "press", press)
			yield* play.expect(radio("Extra high")).toBeAbsent()
			yield* play.expect(Locator.text("Effort", { exact: false })).toBeAbsent()
		}).pipe(Effect.scoped, Effect.provide(layers), (effect) => effect as Effect.Effect<void, unknown>, Effect.runPromise))

	it("picks the next message's model and effort from the composer, kept to what the model takes", () =>
		Effect.gen(function* () {
			yield* (yield* Router.Router).navigate("/w/webhook-retries")
			const play = yield* Play.make(AgentStudioNative, RouterStack.props(StudioRoute))
			yield* play.fire(role("button", { name: /^(Quill 4|Ember Pro)/u }), "press", press)
			yield* play.fire(role("radio", { name: "Quill 4 Deep" }), "press", press)
			yield* play.fire(role("radio", { name: "Max" }), "press", press)
			yield* play.expect(role("button", { name: "Quill 4 Deep · Max" })).toExist()
		}).pipe(Effect.scoped, Effect.provide(layers), (effect) => effect as Effect.Effect<void, unknown>, Effect.runPromise))
})
