import { Effect, Layer } from "effect"
import { TestClock } from "effect/testing"
import { describe, expect, it } from "vitest"
import { sampleClock } from "../../src/templates/shared/clock.ts"
import { SampleLatency } from "../../src/templates/shared/sample.ts"
import { shiftWeek, weekLabel, weekOf, writeDigest } from "../../src/templates/issue-tracker/domain/Digest.ts"
import { defaultStates } from "../../src/templates/issue-tracker/domain/Workspace.ts"
import { Credits } from "../../src/templates/issue-tracker/services/Credits.ts"
import { Digests } from "../../src/templates/issue-tracker/services/Digests.ts"
import { Issues } from "../../src/templates/issue-tracker/services/Issues.ts"

// The weekly digest: a team's week, Monday to Sunday UTC, written up from its issues; kept by team and
// week, written again on request, and only for a week that has started.

const run = <A, E>(effect: Effect.Effect<A, E, Digests | Credits | TestClock.TestClock>) =>
	effect.pipe(
		Effect.provide(Digests.sample.pipe(Layer.provideMerge(Layer.mergeAll(Issues.sample, Credits.sample)))),
		Effect.provide(Layer.mergeAll(Layer.succeed(SampleLatency, 0), TestClock.layer())),
		Effect.runPromise,
	)

const state = (category: string) => defaultStates.find((s) => s.category === category)!.id
const item = (id: string, values: Record<string, string | null>) => ({ id, title: `Title ${id}`, values: { team: "web", ...values } })

describe("issue tracker: weekly digest", () => {
	it("names weeks by their Monday, in UTC", () => {
		expect(weekOf("2026-12-09T23:59:00.000Z")).toBe("2026-12-07")
		expect(weekOf("2026-12-07T00:00:00.000Z")).toBe("2026-12-07")
		expect(weekOf("2026-12-06T23:59:59.000Z")).toBe("2026-11-30")
		expect(shiftWeek("2026-12-07", -1)).toBe("2026-11-30")
		expect(weekLabel("2026-11-30", "en-US")).toBe("Nov 30 – Dec 6")
	})

	it("writes what shipped, what started, what needs attention and what was filed, by key", () => {
		const issues = [
			item("WEB-1", { status: state("completed"), completedAt: "2026-12-08T10:00:00.000Z" }),
			item("WEB-2", { status: state("completed"), completedAt: "2026-11-20T10:00:00.000Z" }),
			item("WEB-3", { status: state("started"), startedAt: "2026-12-07T09:00:00.000Z", priority: "urgent" }),
			item("WEB-4", { status: state("unstarted"), created: "2026-12-09" }),
			item("PLT-1", { team: "plat", status: state("completed"), completedAt: "2026-12-08T10:00:00.000Z" }),
		]
		const text = writeDigest("web", "2026-12-07", "2026-12-10T12:00:00.000Z", issues, defaultStates, [])
		expect(text.split("\n")[0]).toBe("**Shipped 1 issue and started 1; 1 urgent or high still open.**")
		expect(text).toMatch(/### Shipped\n- WEB-1 Title WEB-1\n\n### In flight\n- WEB-3 /u)
		expect(text).toMatch(/### Needs attention\n- WEB-3 /u)
		expect(text).toMatch(/### Filed\n- WEB-4 /u)
		expect(text).not.toContain("PLT-1")
		expect(text).not.toContain("WEB-2")
		expect(writeDigest("web", "2026-11-09", "2026-12-10T12:00:00.000Z", [], defaultStates, [])).toContain("Nothing was completed.")
	})

	it("keeps a digest by team and week, writes it again, and refuses a week that hasn't started", () =>
		run(Effect.gen(function* () {
			const digests = yield* Digests
			const week = weekOf(new Date(yield* sampleClock).toISOString())
			const spent = Effect.map((yield* Credits).credits, (c) => c.uses.filter((u) => u.feature === "writer").length)
			const before = yield* spent
			expect(yield* digests.digest("web", week)).toBeNull()
			const first = yield* digests.write("web", week)
			expect(first.text.startsWith("**")).toBe(true)
			expect(yield* digests.digest("web", week)).toEqual(first)
			expect(yield* digests.digest("plat", week)).toBeNull()
			yield* digests.write("web", week)
			expect((yield* spent) - before).toBe(2)
			expect((yield* Effect.flip(digests.write("web", shiftWeek(week, 1)))).reason).toBe("That week hasn't started.")
		})))
})
