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

// AI clients: grants made and revoked, and calls that wait for the builder's yes, in the service and on a phone.

const fast = Layer.succeed(SampleLatency, 0)
const DAY = 86_400_000

const service = <A, E>(effect: Effect.Effect<A, E, Workflows>) =>
	Effect.runPromise(effect.pipe(Effect.provide(Workflows.sample.pipe(Layer.provide(fast)))))

const layers = Layer.mergeAll(TestHost.layer(), TestDevice.layer("ios"), RouterStack.layer({ routes: WorkflowRoute }), fast)
const phone = <A, E>(effect: Effect.Effect<A, E, Scope.Scope | Layer.Success<typeof layers>>) => effect.pipe(Effect.scoped, Effect.provide(layers), Effect.runPromise)
const press = { x: 0, y: 0 }

describe("AI clients", () => {
	it("makes a grant with a token once, revokes it, and logs both", () =>
		service(Effect.gen(function* () {
			const workflows = yield* Workflows
			const made = yield* workflows.makeGrant({ client: "Night bot", level: 2, reach: [], lifetime: 7 * DAY })
			expect(made.token).toMatch(/^wf_/)
			const { grants } = yield* workflows.clients
			expect(grants[0]).toMatchObject({ id: made.grant, client: "Night bot", level: 2 })
			expect(Date.parse(grants[0]!.expiresAt) - Date.parse(grants[0]!.issuedAt)).toBe(7 * DAY)
			yield* workflows.revokeGrant(made.grant)
			expect((yield* Effect.flip(workflows.revokeGrant(made.grant))).reason).toBe("That grant has already ended.")
			const audit = yield* workflows.auditExport(everything)
			expect(audit.slice(0, 2).map((e) => [e.action, e.target?.label])).toEqual([["Revoked an AI client’s grant", "Night bot"], ["Made a grant for an AI client", "Night bot"]])
		})))

	it("runs an approved call as the builder; revoking declines what still waits", () =>
		service(Effect.gen(function* () {
			const workflows = yield* Workflows
			yield* workflows.answerCall("call-2", "approved")
			expect((yield* workflows.get("urgent-tickets")).status).toBe("off")
			expect((yield* Effect.flip(workflows.answerCall("call-2", "declined"))).reason).toBe("That call was already answered.")
			yield* workflows.revokeGrant("grant-3")
			const { calls } = yield* workflows.clients
			expect(calls.find((c) => c.id === "call-1")?.state).toMatchObject({ _tag: "Answered", choice: "decline" })
			const [latest] = yield* workflows.clientActivity
			expect(latest).toMatchObject({ action: "Turn off Escalate urgent tickets", result: { status: "succeeded", label: "Approved by you" } })
		})))

	it("answers a waiting call and makes a grant on a phone", () =>
		phone(Effect.gen(function* () {
			const play = yield* Play.make(AutomationBuilderNative, RouterStack.props(WorkflowRoute))
			yield* (yield* Router.Router).navigate("/ai-clients")
			yield* play.expect(Locator.text("Waiting for you (2)")).toExist()
			yield* play.expect(Locator.text("Turn off Escalate urgent tickets")).toExist()
			yield* play.fire(Locator.testId("client-grant-name"), "input", { value: "Night bot" })
			yield* play.fire(Locator.testId("client-grant-make"), "press", press)
			yield* play.expect(Locator.testId("client-token")).toExist()
			yield* play.expect(Locator.text("Token for Night bot")).toExist()
		})))

	it("logs each call with how it ended, and narrows the log to what waits on a phone", () =>
		phone(Effect.gen(function* () {
			const play = yield* Play.make(AutomationBuilderNative, RouterStack.props(WorkflowRoute))
			yield* (yield* Router.Router).navigate("/ai-clients")
			yield* play.fire(Locator.testId("client-activity"), "press", press)
			yield* play.expect(Locator.text("Outside the grant’s reach")).toExist()
			yield* play.fire(role("button", { name: "Waiting for you" }), "press", press)
			yield* play.expect(Locator.text("Outside the grant’s reach")).toBeAbsent()
			yield* play.expect(Locator.text("Asked to publish a draft", { exact: false })).toExist()
		})))
})

describe("allowed apps", () => {
	it("stops a step on an app an admin turned off, and says why, until it's allowed again", () =>
		service(Effect.gen(function* () {
			const workflows = yield* Workflows
			yield* workflows.setAppBlocked("chat", true)
			expect((yield* workflows.workspace).blocked).toEqual(["chat"])
			const run = yield* workflows.test("pipeline-digest", "2026-11-30T14:00:00Z")
			expect(run.status).toBe("failed")
			expect(run.reason).toContain("app turned off")
			yield* workflows.setAppBlocked("chat", false)
			expect((yield* workflows.workspace).blocked).toEqual([])
			expect((yield* workflows.auditExport(everything))[0]).toMatchObject({ action: "Allowed an app", target: { label: "Team Chat" } })
		})))

	it("turns an app off from a phone", () =>
		phone(Effect.gen(function* () {
			const play = yield* Play.make(AutomationBuilderNative, RouterStack.props(WorkflowRoute))
			yield* (yield* Router.Router).navigate("/apps")
			yield* play.expect(Locator.text("Team Chat")).toExist()
			yield* play.fire(role("switch", { name: "Team Chat" }), "change", { checked: false })
			const off = Locator.make("Team Chat off", (root) =>
				Locator.elements(root).filter((n) => n.props?.["role"] === "switch" && n.props?.["accessibilityLabel"] === "Team Chat" && (n.props?.["value"] === false || n.props?.["checked"] === false)))
			yield* play.expect(off).toExist()
		})))
})
