import { Effect, Layer } from "effect"
import { describe, expect, it } from "vitest"
import { emptyStep } from "../src/templates/automation-builder/domain/Workflow.ts"
import { seedConnections } from "../src/templates/automation-builder/services/seed.ts"
import { pickStep, setupOf } from "../src/templates/automation-builder/stepSetup.ts"
import { problemOf } from "../src/templates/automation-builder/domain/Workflow.ts"
import { Workflows } from "../src/templates/automation-builder/services/Workflows.ts"
import { SampleLatency } from "../src/templates/shared/sample.ts"

// The API request step: a call under a connection's address, with retries and paging. Its paging
// fields show only for the paging chosen, and its numbers are checked before a test or publish.

const run = <A, E>(effect: Effect.Effect<A, E, Workflows>) =>
	Effect.runPromise(effect.pipe(Effect.provide(Workflows.sample.pipe(Layer.provide(Layer.succeed(SampleLatency, 0))))))

const state = { testing: [], recent: [], connecting: null } as const

describe("API request step", () => {
	const [picked] = pickStep([emptyStep("s1", "action")], { id: "s1", app: "api", event: "request" }, seedConnections, (n) => `p${n}`) ?? []
	const step = picked!
	const shown = (fields: Record<string, string>) =>
		setupOf({ ...step, fields: { ...step.fields, ...fields } }, [step], new Map([["s1", "1"]]), seedConnections, state, "w").fields.map((f) => f.id)

	it("starts as one GET with the first connection, and shows paging fields only for the paging chosen", () => {
		expect(step.fields).toMatchObject({ method: "GET", paging: "none", allowErrors: "false" })
		expect(step.account).toBe("api-orders")
		expect(shown({})).not.toContain("body")
		expect(shown({})).not.toContain("cursorPath")
		expect(shown({ method: "POST" })).toContain("body")
		expect(shown({ paging: "cursor" })).toEqual(expect.arrayContaining(["itemsPath", "cursorPath", "pageParam", "maxPages"]))
		expect(shown({ paging: "cursor" })).not.toContain("pageSize")
	})

	it("says what's wrong with its settings, and ignores a hidden required field", () => {
		const problem = (fields: Record<string, string>) => problemOf({ ...step, fields: { ...step.fields, ...fields } }, [step], seedConnections)
		expect(problem({})).toBe("Fill in Path")
		expect(problem({ path: "v1/orders" })).toBe("Start the path with /")
		expect(problem({ path: "/v1/orders", retries: "9" })).toBe("Retries go up to 5")
		expect(problem({ path: "/v1/orders", paging: "cursor" })).toBe("Fill in Where the next cursor is")
		expect(problem({ path: "/v1/orders", paging: "offset", maxPages: "40" })).toBe("Most pages goes up to 20")
		expect(problem({ path: "/v1/orders", paging: "offset" })).toBe("Fill in Page size")
		expect(problem({ path: "/v1/orders", paging: "link" })).toBeUndefined()
	})

	it("tests with every page collected, and records only the fields that show", () =>
		run(Effect.gen(function* () {
			const workflows = yield* Workflows
			const [first] = yield* workflows.list
			const workflow = yield* workflows.get(first!.id)
			const api = { ...step, id: "api-1", fields: { ...step.fields, path: "/v1/orders", paging: "cursor", cursorPath: "meta.next", maxPages: "5", body: "{}" } }
			yield* workflows.saveSteps(workflow.id, [...workflow.steps, api])
			const result = yield* workflows.testStep(workflow.id, "api-1", "2026-11-30T14:00:00Z")
			expect(result.status).toBe("succeeded")
			expect(result.output["pages"]).toBe("3")
			expect(JSON.parse(result.output["items"] ?? "[]")).toHaveLength(6)
			expect(result.input).not.toHaveProperty("body")
		})))
})
