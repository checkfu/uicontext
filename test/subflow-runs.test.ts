import { TestDevice } from "@effect/ui-native/testing"
import { Router, RouterStack } from "effect/ui"
import { Locator, Play, TestHost } from "effect/ui/testing"
import { Effect, Layer, type Scope } from "effect"
import { describe, expect, it } from "vitest"
import { AutomationBuilderNative } from "../src/templates/automation-builder/native/App.ts"
import { runRoute, WorkflowRoute } from "../src/templates/automation-builder/routes.ts"
import { callLoops, emptyStep, MAX_CALL_DEPTH, type Step } from "../src/templates/automation-builder/domain/Workflow.ts"
import { Workflows } from "../src/templates/automation-builder/services/Workflows.ts"
import { SampleLatency } from "../src/templates/shared/sample.ts"

// Sub-workflows: a run that calls another workflow links to the run it started, that run links
// back, a call loop can't be published, and a run stops when workflows call each other too deep.

const run = <A, E>(effect: Effect.Effect<A, E, Workflows>) =>
	Effect.runPromise(effect.pipe(Effect.provide(Workflows.sample.pipe(Layer.provide(Layer.succeed(SampleLatency, 0))))))

const fast = Layer.succeed(SampleLatency, 0)
const layers = Layer.mergeAll(TestHost.layer(), TestDevice.layer("ios"), RouterStack.layer({ routes: WorkflowRoute }), fast)
const phone = <A, E>(effect: Effect.Effect<A, E, Scope.Scope | Layer.Success<typeof layers>>) => effect.pipe(Effect.scoped, Effect.provide(layers), Effect.runPromise)

const at = "2026-12-01T10:00:00Z"
const tested = { status: "succeeded", at, output: {}, input: {}, stale: false } as const
const called: Step = { ...emptyStep("in", "trigger"), app: "subflow", event: "called", sample: "call-1", test: tested }
const call = (id: string, target: string): Step => ({ ...emptyStep(id), app: "subflow", event: "call", fields: { workflow: target, input: "Hello" }, test: tested })

describe("sub-workflow runs", () => {
	it("links the calling run and the run it started, both ways", async () => {
		const { caller, callee } = await run(Effect.gen(function* () {
			const w = yield* Workflows
			const runs = yield* w.runs("urgent-tickets")
			const ran = runs.find((r) => r.test !== true && r.status === "succeeded")!
			const caller = yield* w.run("urgent-tickets", ran.id)
			const page = caller!.steps.find((s) => s.id === "page")!
			const child = page.started!.href.split("/").pop()!
			return { caller: { run: ran, page }, callee: yield* w.run("on-call", child) }
		}))
		expect(caller.page.started?.label).toMatch(/^Page the on-call · /)
		expect(callee?.run.trigger).toBe("Called by Escalate urgent tickets")
		expect(callee?.run.startedBy?.label).toMatch(/^Escalate urgent tickets › \d+\. /)
		expect(callee?.run.startedBy?.href).toContain(caller.run.id)
	})

	it("refuses to publish a call loop, and says the loop", async () => {
		const steps = [called, call("self", "x")]
		expect(callLoops("x", steps, [], "Loop")).toEqual([{ step: "self", text: expect.stringContaining("Loops: Loop → Loop.") }])
		const problem = await run(Effect.gen(function* () {
			const w = yield* Workflows
			const back = yield* w.saveSteps("on-call", [...(yield* w.get("on-call")).steps, call("back", "urgent-tickets")])
			return yield* Effect.flip(w.publish(back.id, "", at))
		}))
		expect(problem).toMatchObject({ _tag: "NotReadyToPublish", problems: expect.arrayContaining([{ step: "back", text: expect.stringContaining("Page the on-call → Escalate urgent tickets → Page the on-call") }]) })
	})

	it("stops a run whose workflows call each other too deep", async () => {
		const deepest = await run(Effect.gen(function* () {
			const w = yield* Workflows
			const ids: Array<string> = []
			for (let i = 0; i < MAX_CALL_DEPTH; i++) ids.push((yield* w.create({ title: `Level ${i + 1}`, steps: [called] })).id)
			// each level calls the next, published from the last so none loops
			for (let i = ids.length - 1; i >= 0; i--) {
				yield* w.saveSteps(ids[i]!, [called, call("next", ids[i + 1] ?? "on-call")])
				yield* w.publish(ids[i]!, "", at)
				yield* w.setOn(ids[i]!, true)
			}
			const top = yield* w.get("urgent-tickets")
			yield* w.saveSteps("urgent-tickets", top.steps.map((s) => (s.id === "page" ? { ...s, fields: { ...s.fields, workflow: ids[0]! } } : s)))
			const first = (yield* w.runs("urgent-tickets")).find((r) => r.test !== true)!
			yield* w.replay("urgent-tickets", [first.id], "start", at)
			const levels = yield* Effect.forEach(ids, (id) => w.runs(id))
			return levels.map((r) => r[0])
		}))
		expect(deepest.slice(0, MAX_CALL_DEPTH - 2).every((r) => r?.status === "succeeded")).toBe(true)
		expect(deepest[MAX_CALL_DEPTH - 2]).toMatchObject({ status: "failed", reason: expect.stringContaining(`workflows called each other ${MAX_CALL_DEPTH} deep`) })
		expect(deepest[MAX_CALL_DEPTH - 1]).toBeUndefined()
	})

	it("links both ways on a phone", async () => {
		const ids = await run(Effect.gen(function* () {
			const w = yield* Workflows
			const ran = (yield* w.runs("urgent-tickets")).find((r) => r.test !== true && r.status === "succeeded")!
			const page = (yield* w.run("urgent-tickets", ran.id))!.steps.find((s) => s.id === "page")!
			return { caller: ran.id, callee: page.started!.href.split("/").pop()! }
		}))
		await phone(Effect.gen(function* () {
			const play = yield* Play.make(AutomationBuilderNative, RouterStack.props(WorkflowRoute))
			const router = yield* Router.Router
			yield* router.navigate(WorkflowRoute.print(runRoute("urgent-tickets", ids.caller)))
			yield* play.expect(Locator.testId("run-started-page")).toExist()
			yield* router.navigate(WorkflowRoute.print(runRoute("on-call", ids.callee)))
			yield* play.expect(Locator.testId("run-started-by")).toExist()
			yield* play.expect(Locator.text("Called by Escalate urgent tickets", { exact: false })).toExist()
		}))
	})

	it("fails the call step itself when the workflow it calls is off", async () => {
		const page = await run(Effect.gen(function* () {
			const w = yield* Workflows
			yield* w.setOn("on-call", false)
			const first = (yield* w.runs("urgent-tickets")).find((r) => r.test !== true)!
			const [again] = yield* w.replay("urgent-tickets", [first.id], "start", at)
			return { run: again!, step: (yield* w.run("urgent-tickets", again!.id))!.steps.find((s) => s.id === "page")! }
		}))
		expect(page.step).toMatchObject({ status: "failed", reason: "Page the on-call is off, so it didn’t start." })
		expect(page.run.status).toBe("failed")
	})
})
