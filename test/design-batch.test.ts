import { Effect, Layer, Stream } from "effect"
import { describe, expect, it } from "vitest"
import { SampleLatency } from "../src/templates/shared/sample.ts"
import { batchShapes, finishedBy, keepOnly, planOf, planProgress, variationsOf } from "../src/templates/design-tool/domain/Batch.ts"
import { type AgentStep, DesignAgent, planScreens } from "../src/templates/design-tool/services/DesignAgent.ts"
import { allComponents, colorTokens } from "../src/templates/design-tool/services/seed.ts"

const request = { prompt: "A settings screen", x: 0, y: 0, prefix: "r1", colors: colorTokens, components: allComponents }
const steps = (more: Partial<typeof request> & { done?: ReadonlyArray<string>; note?: string }) =>
	Effect.runPromise(Effect.gen(function* () {
		const agent = yield* DesignAgent
		return yield* Stream.runCollect(agent.generate({ ...request, ...more }))
	}).pipe(Effect.provide(Layer.merge(DesignAgent.sample, Layer.succeed(SampleLatency, 0))))) as Promise<ReadonlyArray<AgentStep>>

describe("agent batches", () => {
	const frames = [{ id: "a", name: "A" }, { id: "b", name: "B" }, { id: "c", name: "C" }]

	it("marks the plan as it goes, and says how far it got", () => {
		const plan = planOf(frames, ["a"], "b", true)
		expect(plan.map((s) => s.status)).toEqual(["done", "doing", "todo"])
		expect(planProgress(plan)).toBe("1 of 3 frames")
		// stopped: the frame it was on waits
		expect(planOf(frames, ["a"], "b", false).map((s) => s.status)).toEqual(["done", "todo", "todo"])
		expect(finishedBy("a", "b", false)).toBe("a")
		expect(finishedBy("a", "a", false)).toBeNull()
		expect(finishedBy("a", "b", true)).toBeNull()
	})

	it("keeps one variation and reverts the others still waiting", () => {
		expect(variationsOf(frames, ["a"]).map((f) => f.id)).toEqual(["b", "c"])
		expect(keepOnly(frames, ["a"], "b")).toEqual(["c"])
		expect(keepOnly(frames, [], "a")).toEqual(["b", "c"])
	})

	it("finds a run's shapes on the page by its prefix", () => {
		const shape = (id: string) => ({ id, kind: "rect" as const, name: id, x: 0, y: 0, w: 1, h: 1 })
		expect(batchShapes([shape("r1-0"), shape("r10-0"), shape("r1-0-title"), shape("x")], "r1")).toEqual(["r1-0", "r1-0-title"])
	})

	it("resumes past what's drawn, with the note first", async () => {
		const plan = planScreens(request)
		const first = plan.frames[0]!
		const done = [...plan.frames.map((f) => f.frame.id), first.layers[0]!.id, first.layers[1]!.id]
		const resumed = await steps({ done, note: "warmer" })
		expect(resumed[0]).toEqual({ _tag: "Thought", text: "Taking your note: “warmer”" })
		const drawn = resumed.flatMap((s) => (s._tag === "Drew" ? s.shapes.map((x) => x.id) : []))
		expect(drawn.some((id) => done.includes(id))).toBe(false)
		const all = [...plan.frames.flatMap((f) => [f.frame.id, ...f.layers.map((l) => l.id)])]
		expect(new Set([...drawn, ...done])).toEqual(new Set(all))
		expect(resumed.at(-1)?._tag).toBe("Finished")
	})
})
