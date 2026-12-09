import { Effect, Layer } from "effect"
import { describe, expect, it } from "vitest"
import { casesProblem, judge, modelsFor, parseCases, parseSchema, passCounts, schemaProblem } from "../src/domain/AiStepQuality.ts"
import { aiOutputs, answer } from "../src/templates/automation-builder/domain/AiSteps.ts"
import { publishProblemsOf, problemOf } from "../src/templates/automation-builder/domain/Workflow.ts"
import { Workflows } from "../src/templates/automation-builder/services/Workflows.ts"
import { seedConnections } from "../src/templates/automation-builder/services/seed.ts"
import { setupOf } from "../src/templates/automation-builder/stepSetup.ts"
import { SampleLatency } from "../src/templates/shared/sample.ts"

// An AI step's quality tools: an output schema the reply must match, asking again after a bad reply,
// and test cases on each model it names, which a publish waits on.

const run = <A, E>(effect: Effect.Effect<A, E, Workflows>) =>
	Effect.runPromise(effect.pipe(Effect.provide(Workflows.sample.pipe(Layer.provide(Layer.succeed(SampleLatency, 0))))))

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
})
