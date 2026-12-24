import { TestDevice } from "@effect/ui-native/testing"
import { Router, RouterStack } from "effect/ui"
import { Locator, Play, TestHost } from "effect/ui/testing"
import { Effect, Layer, type Scope } from "effect"
import { describe, expect, it } from "vitest"
import { everything } from "../src/templates/automation-builder/domain/AuditLog.ts"
import { AutomationBuilderNative } from "../src/templates/automation-builder/native/App.ts"
import { WorkflowRoute } from "../src/templates/automation-builder/routes.ts"
import { Workflows } from "../src/templates/automation-builder/services/Workflows.ts"
import { SampleLatency } from "../src/templates/shared/sample.ts"
import { role } from "./hosts/native.ts"

const fast = Layer.succeed(SampleLatency, 0)

const service = <A, E>(effect: Effect.Effect<A, E, Workflows>) =>
	Effect.runPromise(effect.pipe(Effect.provide(Workflows.sample.pipe(Layer.provide(fast)))))

const layers = Layer.mergeAll(TestHost.layer(), TestDevice.layer("ios"), RouterStack.layer({ routes: WorkflowRoute }), fast)
const phone = <A, E>(effect: Effect.Effect<A, E, Scope.Scope | Layer.Success<typeof layers>>) => effect.pipe(Effect.scoped, Effect.provide(layers), Effect.runPromise)
const press = { x: 0, y: 0 }

// Saving a workflow as a team template: its steps without accounts or tests, found under Templates
// by the team, and removed by its author or an admin.

describe("team templates", () => {
	it("saves a workflow's steps without accounts or tests, refuses a repeat name, and removes it", () =>
		service(Effect.gen(function* () {
			const workflows = yield* Workflows
			const saved = yield* workflows.saveAsTemplate("urgent-tickets", { title: "Our escalation", description: "", category: "Support" }, "2026-11-30T14:00:00Z")
			expect(saved.team).toMatchObject({ author: "Tariq Hassan", canRemove: true })
			expect((yield* workflows.templates)[0]?.id).toBe(saved.id)
			const again = yield* Effect.flip(workflows.saveAsTemplate("urgent-tickets", { title: " our escalation ", description: "", category: "Support" }, "2026-11-30T14:01:00Z"))
			expect(again.reason).toBe("Your team already has a template with that name.")
			const blank = yield* Effect.flip(workflows.saveAsTemplate("urgent-tickets", { title: " ", description: "", category: "Support" }, "2026-11-30T14:01:00Z"))
			expect(blank.reason).toBe("Give the template a name.")
			const made = yield* workflows.useTemplate(saved.id, "success")
			expect(made.steps.every((s) => s.test === null)).toBe(true)
			yield* workflows.removeTemplate(saved.id)
			expect((yield* workflows.templates).some((t) => t.id === saved.id)).toBe(false)
			const starter = yield* Effect.flip(workflows.removeTemplate("route-leads"))
			expect(starter.reason).toBe("Starter templates come with the app and stay.")
			expect((yield* workflows.auditExport(everything)).find((e) => e.action === "Removed a team template")?.target).toMatchObject({ label: "Our escalation" })
		})))

	it("saves from a phone, and the team finds it under Templates", () =>
		phone(Effect.gen(function* () {
			const play = yield* Play.make(AutomationBuilderNative, RouterStack.props(WorkflowRoute))
			const router = yield* Router.Router
			yield* router.navigate("/workflows/urgent-tickets")
			yield* play.fire(Locator.testId("save-as-template"), "press", press)
			yield* play.fire(Locator.testId("save-template"), "press", press)
			yield* play.expect(Locator.text("Saved “Escalate urgent tickets”. Find it under Templates.")).toExist()
			yield* router.navigate("/templates")
			yield* play.fire(role("button", { name: "From your team" }), "press", press)
			yield* play.expect(Locator.text("Escalate urgent tickets", { exact: false })).toExist()
			yield* play.expect(Locator.text("Route new leads by company size", { exact: false })).toBeAbsent()
			yield* play.fire(Locator.testId("ask-remove-team-0"), "press", press)
			yield* play.fire(Locator.testId("remove-team-0"), "press", press)
			yield* play.expect(Locator.text("Removed the template. Workflows made from it keep their steps.")).toExist()
		})))
})
