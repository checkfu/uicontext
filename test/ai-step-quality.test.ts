import { TestDevice } from "@effect/ui-native/testing"
import { Router, RouterStack } from "effect/ui"
import { Locator, Play, TestHost } from "effect/ui/testing"
import { Effect, Layer, type Scope } from "effect"
import { AutomationBuilderNative } from "../src/templates/automation-builder/native/App.ts"
import { WorkflowRoute } from "../src/templates/automation-builder/routes.ts"
import { describe, expect, it } from "vitest"
import { casesProblem, judge, modelsFor, overCap, parseCases, parseSchema, passCounts, replyCapOf, replyCapProblem, schemaProblem, styleLines } from "../src/domain/AiStepQuality.ts"
import { aiOutputs, answer, styleOf } from "../src/templates/automation-builder/domain/AiSteps.ts"
import { publishProblemsOf, problemOf } from "../src/templates/automation-builder/domain/Workflow.ts"
import { Workflows } from "../src/templates/automation-builder/services/Workflows.ts"
import { seedConnections } from "../src/templates/automation-builder/services/seed.ts"
import { setupOf } from "../src/templates/automation-builder/stepSetup.ts"
import { SampleLatency } from "../src/templates/shared/sample.ts"

// An AI step's quality tools: an output schema the reply must match, asking again after a bad reply,
// and test cases on each model it names, which a publish waits on.

const run = <A, E>(effect: Effect.Effect<A, E, Workflows>) =>
	Effect.runPromise(effect.pipe(Effect.provide(Workflows.sample.pipe(Layer.provide(Layer.succeed(SampleLatency, 0))))))

const layers = Layer.mergeAll(TestHost.layer(), TestDevice.layer("ios"), RouterStack.layer({ routes: WorkflowRoute }), Layer.succeed(SampleLatency, 0))
const phone = <A, E>(effect: Effect.Effect<A, E, Scope.Scope | Layer.Success<typeof layers>>) => effect.pipe(Effect.scoped, Effect.provide(layers), Effect.runPromise)

const schema = '{"properties": {"sentiment": {"type": "string", "enum": ["good", "bad"]}, "score": {"type": "number"}}}'

describe("AI step quality", () => {
	it("reads a schema and says what a reply gets wrong", () => {
		const parsed = parseSchema(schema)
		expect(parsed.ok && parsed.value?.required).toEqual(["sentiment", "score"])
		expect(parseSchema("{nope").ok).toBe(false)
		expect(parseSchema('{"properties": {"model": {}}}')).toMatchObject({ ok: false, problem: "“model” is taken: the step adds it itself." })
		if (!parsed.ok || parsed.value === null) throw new Error("no schema")
		expect(schemaProblem(parsed.value, { sentiment: "good" })).toBe("“score” is missing.")
		expect(schemaProblem(parsed.value, { sentiment: "meh", score: 1 })).toBe("“sentiment” is “meh”, not one of good, bad.")
		expect(schemaProblem(parsed.value, { sentiment: "bad", score: 0.2 })).toBeUndefined()
	})

	it("reads cases, judges answers, and runs each on at most three models", () => {
		const [first, second] = parseCases("Charged twice\n=> billing\n---\nIt crashes\n=> label=bug; reason~crash", "label")
		expect(first?.checks).toEqual([{ key: "label", mode: "equals", value: "billing" }])
		expect(judge(second!, { label: "Bug ", reason: "It crashes on save" })).toEqual([])
		expect(judge(second!, { label: "billing" })).toEqual(["label was “billing”, wanted “bug”", "no “reason” in the answer"])
		expect(casesProblem("Charged twice\n---\n=> bug")).toBe("Case 1 needs a sample, then a line starting => with what the answer must hold.")
		expect(modelsFor("standard", "fast, deep, fast, other")).toEqual(["standard", "fast", "deep"])
		expect(passCounts([{ case: 1, model: "fast", passed: true, problems: [] }, { case: 2, model: "fast", passed: false, problems: ["x"] }])).toEqual([{ model: "fast", passed: 1, total: 2 }])
	})

	it("gives later steps the schema's properties, and asks again when a reply misses one", () => {
		const step = { app: "ai", event: "prompt", fields: { instructions: "Thanks, it works", schema, model: "fast", retries: "0" } }
		expect(aiOutputs(step)?.map((o) => [o.path, o.label, o.type])).toEqual([["sentiment", "Sentiment", "text"], ["score", "Score", "number"], ["model", "Model used", "text"]])
		expect(answer(step, "Thanks, it works")).toMatchObject({ retried: 0, problem: "“score” is missing." })
		expect(answer({ ...step, fields: { ...step.fields, retries: "1" } }, "Thanks, it works")).toMatchObject({ retried: 1, problem: undefined, output: { sentiment: "good", score: "0.8", model: "fast" } })
	})

	it("holds a step with a bad schema, shows why under the field, and tests cases on each model before a publish", () =>
		run(Effect.gen(function* () {
			const workflows = yield* Workflows
			const made = yield* workflows.useTemplate("sort-tickets", "ops")
			const sort = made.steps.find((s) => s.id === "sort")!
			const broken = { ...sort, event: "prompt", fields: { instructions: "Hi", schema: "{" } }
			expect(problemOf(broken, made.steps, seedConnections)).toBe("Fix the output schema")
			const setup = setupOf(broken, made.steps, new Map([["sort", "2"]]), seedConnections, { testing: [], recent: [], connecting: null }, made.id)
			expect(setup.fields?.find((f) => f.id === "schema")?.error).toBe("The output schema isn’t valid JSON.")
			expect(setup.fields?.find((f) => f.id === "schema")?.plain).toBe(true)
			const tested = yield* workflows.testStep(made.id, "sort", "2026-11-30T14:00:00Z")
			expect(tested.status).toBe("succeeded")
			expect(tested.cases?.map((c) => `${c.case} ${c.model} ${c.passed}`)).toEqual(["1 standard true", "1 fast true", "2 standard true", "2 fast false", "3 standard true", "3 fast false"])
			const after = yield* workflows.get(made.id)
			expect(publishProblemsOf(after.steps, seedConnections)).toContainEqual({ step: "sort", text: "A test case fails" })
			const checks = setupOf(after.steps.find((s) => s.id === "sort")!, after.steps, new Map([["sort", "2"]]), seedConnections, { testing: [], recent: [], connecting: null }, made.id).test?.checks
			expect(checks?.label).toBe("Test cases")
			expect(checks?.items[3]).toEqual({ label: "Case 2 on Fast", passed: false, detail: "label was “billing”, wanted “bug”" })
		})))

	it("caps a reply's length and sets how varied it is, and asks again when a reply runs long", () => {
		expect(replyCapProblem("")).toBeUndefined()
		expect(replyCapProblem("8")).toBe("Write a whole number of tokens from 16 to 8000, or leave it empty for no limit.")
		expect(replyCapProblem("2.5")).toBeDefined()
		expect(replyCapOf("40")).toBe(40)
		expect(replyCapOf("abc")).toBeNull()
		expect(overCap(16, "x".repeat(97))).toBe("The reply is longer than the 16 tokens this step allows.")
		expect(overCap(null, "x".repeat(9000))).toBeUndefined()
		expect(styleLines(40, "precise")).toEqual(["Keep the whole reply under 40 tokens (about 120 characters).", "Be precise and literal: give the most likely answer, the same way each time."])
		const step = { app: "ai", event: "prompt", fields: { instructions: "Reply to Iris", maxTokens: "16", creativity: "creative" } }
		expect(styleOf(step)).toHaveLength(2)
		expect(answer(step, "My order is late")).toMatchObject({ retried: 0, bad: "length", problem: "The reply is longer than the 16 tokens this step allows." })
		const again = answer({ ...step, fields: { ...step.fields, retries: "1" } }, "My order is late")
		expect(again).toMatchObject({ retried: 1, problem: undefined })
		expect(again.output["text"]!.length).toBeLessThanOrEqual(48)
	})

	it("shows the extra instructions with a test, and says how to fix a reply that runs long", () =>
		run(Effect.gen(function* () {
			const workflows = yield* Workflows
			const made = yield* workflows.useTemplate("sort-tickets", "ops")
			const sort = made.steps.find((s) => s.id === "sort")!
			const capped = { ...sort, event: "prompt", fields: { instructions: "Write to {{ticket.customer}}", maxTokens: "16" } }
			yield* workflows.saveSteps(made.id, made.steps.map((s) => (s.id === "sort" ? capped : s)))
			const tested = yield* workflows.testStep(made.id, "sort", "2026-11-30T14:00:00Z")
			expect(tested).toMatchObject({ status: "failed", error: "The reply is longer than the 16 tokens this step allows. Turn on Retry on a bad reply, or allow a longer reply." })
			expect(tested.input["Also asked"]).toBe("Keep the whole reply under 16 tokens (about 48 characters).")
			const odd = setupOf({ ...capped, fields: { ...capped.fields, maxTokens: "lots" } }, made.steps, new Map([["sort", "2"]]), seedConnections, { testing: [], recent: [], connecting: null }, made.id)
			expect(odd.fields?.find((f) => f.id === "maxTokens")?.error).toContain("whole number of tokens")
			expect(problemOf({ ...capped, fields: { ...capped.fields, maxTokens: "lots" } }, made.steps, seedConnections)).toBe("Fix the longest reply")
		})))

	it("runs every AI step's test cases from the editor, and says how each model did", () =>
		run(Effect.gen(function* () {
			const workflows = yield* Workflows
			const made = yield* workflows.useTemplate("sort-tickets", "ops")
			const summary = yield* workflows.runCases(made.id, "2026-11-30T14:00:00Z")
			expect(summary).toBe("Test cases: Standard 3 of 3 pass; Fast 1 of 3 pass. 2. Sort the ticket fails case 2 on Fast and case 3 on Fast.")
			const after = yield* workflows.get(made.id)
			expect(after.steps.find((s) => s.id === "sort")?.test?.cases).toHaveLength(6)
			expect(yield* workflows.runCases("urgent-tickets", "2026-11-30T14:00:00Z")).toBe("No AI step has test cases yet.")
		})))

	it("runs the test cases from a phone", () =>
		phone(Effect.gen(function* () {
			const play = yield* Play.make(AutomationBuilderNative, RouterStack.props(WorkflowRoute))
			const router = yield* Router.Router
			yield* router.navigate("/templates")
			yield* play.fire(Locator.testId("use-sort-tickets"), "press", { x: 0, y: 0 })
			yield* play.fire(Locator.testId("run-cases"), "press", { x: 0, y: 0 })
			yield* play.expect(Locator.text("Standard 3 of 3 pass; Fast 1 of 3 pass.", { exact: false })).toExist()
		})))
})
