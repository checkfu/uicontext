import { TestDevice } from "@effect/ui-native/testing"
import { Router, RouterStack } from "effect/ui"
import { Locator, Play, TestHost } from "effect/ui/testing"
import { Effect, Layer, type Scope } from "effect"
import { describe, expect, it } from "vitest"
import { covering, digestOf, grant, limitsOf, missingYes, ranOut, revoke, type StandingApproval, standingKey, use } from "../src/domain/StandingApproval.ts"
import { everything } from "../src/templates/automation-builder/domain/AuditLog.ts"
import { givenNotice, limitOf, MAX_DAYS, MAX_RUNS } from "../src/templates/automation-builder/standingApprovals.ts"
import { AutomationBuilderNative } from "../src/templates/automation-builder/native/App.ts"
import { WorkflowRoute } from "../src/templates/automation-builder/routes.ts"
import { Workflows } from "../src/templates/automation-builder/services/Workflows.ts"
import { SampleLatency } from "../src/templates/shared/sample.ts"
import { role } from "./hosts/native.ts"

// A step that changes something through an account runs only under its owner's yes for that exact
// version: publishing or testing gives the yes for your own accounts, a change to the steps needs a
// new one, and the owner takes it back (or gives it again) from Connections.

const fast = Layer.succeed(SampleLatency, 0)
const service = <A, E>(effect: Effect.Effect<A, E, Workflows>) =>
	Effect.runPromise(effect.pipe(Effect.provide(Workflows.sample.pipe(Layer.provide(fast)))))
const layers = Layer.mergeAll(TestHost.layer(), TestDevice.layer("ios"), RouterStack.layer({ routes: WorkflowRoute }), fast)
const phone = <A, E>(effect: Effect.Effect<A, E, Scope.Scope | Layer.Success<typeof layers>>) => effect.pipe(Effect.scoped, Effect.provide(layers), Effect.runPromise)
const at = "2026-11-30T14:00:00Z"

const yes = (over: Partial<StandingApproval> = {}): StandingApproval => ({
	key: standingKey("w", "d1", "c", "t"), automation: "w", digest: "d1", connection: "c", tool: "t", grantee: "dev", grantedBy: "tariq", at, ...over,
})

describe("standing approvals", () => {
	it("keys a yes to one exact version, and says whose yes is missing", () => {
		expect(digestOf({ a: [1, 2] })).toBe(digestOf({ a: [1, 2] }))
		expect(digestOf({ a: [1, 2] })).not.toBe(digestOf({ a: [2, 1] }))
		const first = yes()
		const newer = yes({ key: standingKey("w", "d2", "c", "t"), digest: "d2" })
		expect(grant([first], newer)).toEqual([newer])
		expect(covering([first], first.key)).toBe(first)
		const taken = revoke([first], first.key, at)
		expect(covering(taken, first.key)).toBeUndefined()
		const words = { owner: "Dev Patel", account: "ops@northwind.example", mine: false }
		expect(missingYes({ standings: [], key: first.key, ...words })).toBe("Waits for Dev Patel’s yes to use ops@northwind.example.")
		expect(missingYes({ standings: taken, key: first.key, ...words })).toBe("Dev Patel took back their yes for this step on ops@northwind.example.")
		expect(missingYes({ standings: taken, key: first.key, ...words, mine: true })).toBe("You took back your yes for this step on ops@northwind.example.")
		expect(missingYes({ standings: [first], key: first.key, ...words })).toBeUndefined()
	})

	it("limits a yes to so many runs or days", () => {
		const limited = yes(limitsOf({ uses: 1, days: 30, at }))
		expect(limited).toMatchObject({ usesLeft: 1, usesGranted: 1, expiresAt: "2026-12-30T14:00:00.000Z" })
		expect(covering([limited], limited.key, at)).toBe(limited)
		expect(covering([limited], limited.key, "2026-12-30T14:00:00.000Z")).toBeUndefined()
		const spent = use([limited], limited.key)
		expect(ranOut(spent[0]!)).toBe(true)
		expect(missingYes({ standings: spent, key: limited.key, owner: "Dev Patel", account: "ops@northwind.example", mine: false, now: at })).toBe("Dev Patel’s yes for this step on ops@northwind.example ran out.")
	})

	it("stops a step whose owner took the yes back, and runs it again once given", () =>
		service(Effect.gen(function* () {
			const workflows = yield* Workflows
			const mine = yield* workflows.standings
			expect(mine.every((s) => s.grantedBy === "tariq")).toBe(true)
			const laptop = mine.find((s) => s.automation === "new-hire" && s.connection === "tasks-ops")
			expect(laptop).toBeDefined()
			// someone else's workflow runs under Tariq's yes for his shared mail account
			expect(mine.some((s) => s.automation === "event-signups" && s.connection === "mail-team" && s.grantee === "dev")).toBe(true)
			yield* workflows.setStanding(laptop!.key, false)
			expect((yield* workflows.auditExport(everything))[0]).toMatchObject({ action: "Took back a standing yes", target: { label: "New hire onboarding" } })
			yield* workflows.send("new-hire", [{ name: "Ada" }], at)
			const stopped = yield* workflows.run("new-hire", (yield* workflows.runs("new-hire"))[0]!.id)
			expect(stopped?.run.status).toBe("failed")
			expect(stopped?.steps.find((s) => s.id === "laptop")).toMatchObject({ status: "failed", reason: "You took back your yes for this step on Northwind projects.", reasonHref: "/connections" })
			yield* workflows.setStanding(laptop!.key, true)
			yield* workflows.send("new-hire", [{ name: "Grace" }], at)
			const ran = yield* workflows.run("new-hire", (yield* workflows.runs("new-hire"))[0]!.id)
			expect(ran?.steps.find((s) => s.id === "laptop")?.status).toBe("succeeded")
			// the step names the yes it ran under
			expect(ran?.steps.find((s) => s.id === "laptop")?.ranUnder).toMatch(/^Tariq Hassan’s standing yes, given Nov 30$/u)
		})))

	it("needs the other owner's yes again once the steps change", () =>
		service(Effect.gen(function* () {
			const workflows = yield* Workflows
			const before = yield* workflows.get("event-signups")
			const steps = before.steps.map((s) => (s.id === "confirm" ? { ...s, fields: { ...s.fields, subject: "See you there, {{signup.name}}" } } : s))
			yield* workflows.saveSteps("event-signups", steps)
			yield* workflows.publish("event-signups", "", at)
			// publishing was Tariq's yes for his own account in the new version
			const mail = (yield* workflows.standings).filter((s) => s.automation === "event-signups" && s.connection === "mail-team")
			expect(mail).toHaveLength(1)
			yield* workflows.send("event-signups", [{ name: "Ada" }], at)
			const run = yield* workflows.run("event-signups", (yield* workflows.runs("event-signups"))[0]!.id)
			expect(run?.steps.find((s) => s.id === "row")).toMatchObject({ status: "failed", reason: "Waits for Dev Patel’s yes to use ops@northwind.example." })
		})))

	it("asks the account's owner when a new version needs their yes, and runs once they say yes", () =>
		service(Effect.gen(function* () {
			const workflows = yield* Workflows
			const asked = (yield* workflows.yesRequests).filter((r) => r.state._tag === "Pending")
			expect(asked).toMatchObject([{ automation: "failed-payment", connection: "mail-team", grantee: "priya", askedBy: "priya" }])
			expect(yield* workflows.waitingYes("failed-payment")).toEqual([{ step: "email", text: "Waits for your yes to use team@northwind.example." }])
			yield* workflows.answerYes(asked[0]!.id, "approved", at, 30)
			expect(yield* workflows.waitingYes("failed-payment")).toEqual([])
			expect((yield* workflows.standings).filter((s) => s.automation === "failed-payment" && s.connection === "mail-team")).toMatchObject([{ expiresAt: "2026-12-30T14:00:00.000Z" }])
			expect((yield* workflows.auditExport(everything))[0]).toMatchObject({ action: "Gave a standing yes", target: { label: "Failed payment follow-up" } })
			expect(yield* Effect.flip(workflows.answerYes(asked[0]!.id, "declined", at))).toMatchObject({ _tag: "ApprovalGone" })
			// a yes for so many runs counts each run
			const tasks = () => Effect.map(workflows.standings, (all) => all.find((s) => s.automation === "urgent-tickets" && s.connection === "tasks-ops"))
			expect(yield* tasks()).toMatchObject({ usesLeft: 7, usesGranted: 20 })
			yield* workflows.send("urgent-tickets", [{ subject: "Checkout is down" }], at)
			expect((yield* tasks())?.usesLeft).toBe(6)
			// publishing a change to someone else's step asks them, and the editor says who
			const signups = yield* workflows.get("event-signups")
			yield* workflows.saveSteps("event-signups", signups.steps.map((s) => (s.id === "row" ? { ...s, fields: { ...s.fields, sheet: "guests" } } : s)))
			yield* workflows.publish("event-signups", "", at)
			expect(yield* workflows.waitingYes("event-signups")).toEqual([{ step: "row", text: "Waits for Dev Patel’s yes to use ops@northwind.example." }])
		})))

	it("says yes from a phone", () =>
		phone(Effect.gen(function* () {
			const play = yield* Play.make(AutomationBuilderNative, RouterStack.props(WorkflowRoute))
			yield* (yield* Router.Router).navigate("/approvals")
			yield* play.expect(Locator.text("Asking for your yes")).toExist()
			yield* play.fire(role("button", { name: "Say yes" }), "press", { x: 0, y: 0 })
			yield* play.expect(role("button", { name: "Say yes" })).toHaveCount(0)
		})))

	it("lets only an account's owner disconnect it", () =>
		service(Effect.gen(function* () {
			const workflows = yield* Workflows
			expect(yield* Effect.flip(workflows.disconnect("chat-northwind"))).toMatchObject({ reason: "Only Priya Sethi can disconnect it." })
			expect((yield* workflows.connections).some((c) => c.id === "chat-northwind")).toBe(true)
		})))

	it("gives a yes again with limits, and checks what's typed", () =>
		service(Effect.gen(function* () {
			const workflows = yield* Workflows
			const laptop = (yield* workflows.standings).find((s) => s.automation === "new-hire" && s.connection === "tasks-ops")!
			yield* workflows.setStanding(laptop.key, false)
			yield* workflows.limitStanding(laptop.key, 5, 7)
			const given = (yield* workflows.standings).find((s) => s.key === laptop.key)
			expect(given).toMatchObject({ usesLeft: 5, usesGranted: 5 })
			expect(given?.revokedAt).toBeUndefined()
			expect(given?.expiresAt).toBeDefined()
			expect(limitOf("", MAX_RUNS, "runs")).toEqual({})
			expect(limitOf("0", MAX_DAYS, "days").problem).toBe("Enter whole days from 1 to 365, or leave it empty.")
			expect(givenNotice(5, 7)).toBe("Gave your yes for 5 runs or 7 days, whichever ends first.")
		})))

	it("gives a yes with limits from a phone", () =>
		phone(Effect.gen(function* () {
			const play = yield* Play.make(AutomationBuilderNative, RouterStack.props(WorkflowRoute))
			yield* (yield* Router.Router).navigate("/connections")
			// the step is one row that opens the steps in a sheet, not a radio per step on the page
			yield* play.fire(role("button", { name: "Step: Failed payment follow-up: Send email" }), "press", { x: 0, y: 0 })
			yield* play.fire(role("radio", { name: "New hire onboarding: Create task" }), "press", { x: 0, y: 0 })
			yield* play.expect(role("button", { name: "Step: New hire onboarding: Create task" })).toExist()
			yield* play.fire(Locator.testId("limit-runs"), "input", { value: "3" })
			yield* play.fire(Locator.testId("limit-give"), "press", { x: 0, y: 0 })
			yield* play.expect(Locator.text("Gave your yes for 3 runs.")).toExist()
		})))

	it("takes a yes back from a phone", () =>
		phone(Effect.gen(function* () {
			const play = yield* Play.make(AutomationBuilderNative, RouterStack.props(WorkflowRoute))
			yield* (yield* Router.Router).navigate("/connections")
			const row = "New hire onboarding: Create task"
			yield* play.expect(Locator.text("Standing approvals")).toExist()
			yield* play.fire(role("switch", { name: row }), "change", { checked: false })
			yield* play.expect(Locator.text("Took back your yes. The step stops until you give it again.")).toExist()
		})))
})
