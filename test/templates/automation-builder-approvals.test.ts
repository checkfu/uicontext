import { Effect, Layer } from "effect"
import { describe, expect, it } from "vitest"
import { Workflows } from "../../src/templates/automation-builder/services/Workflows.ts"
import { SampleLatency } from "../../src/templates/shared/sample.ts"

// An approval step holds a real run until its approver answers: approving continues the same run,
// declining stops it there. Tests and seeded history approve at once.

const sample = <A, E>(effect: Effect.Effect<A, E, Workflows>) =>
	Effect.runPromise(effect.pipe(Effect.provide(Workflows.sample.pipe(Layer.provide(Layer.succeed(SampleLatency, 0))))))

describe("automation builder approvals", () => {
	it("lists waiting runs, and continues one when it's approved", () =>
		sample(Effect.gen(function* () {
			const workflows = yield* Workflows
			const pending = (yield* workflows.approvals).filter((a) => a.state._tag === "Pending")
			expect(pending.map((a) => a.title)).toEqual(["Invoice Morrow Labs, 60 seats for $7,200", "Invoice Halcyon Health, 240 seats for $28,800"])
			const waiting = (yield* workflows.runs("deal-invoice")).find((r) => r.id === pending[0]!.run)
			expect([waiting?.status, waiting?.statusLabel]).toEqual(["waiting", "Needs approval"])
			const before = yield* workflows.run("deal-invoice", pending[0]!.run)
			expect(before?.steps.map((s) => s.status)).toEqual(["succeeded", "succeeded", "waiting", "queued", "queued"])

			const answered = yield* workflows.decide(pending[0]!.id, "approved", "2026-12-01T10:00:00Z")
			expect(answered.state._tag).toBe("Answered")
			const after = yield* workflows.run("deal-invoice", pending[0]!.run)
			expect(after?.run.status).toBe("succeeded")
			expect(after?.steps.map((s) => s.status)).toEqual(["succeeded", "succeeded", "succeeded", "succeeded", "succeeded"])
			expect((yield* workflows.runs("deal-invoice")).filter((r) => r.id === pending[0]!.run)).toHaveLength(1)
			const again = yield* Effect.flip(workflows.decide(pending[0]!.id, "declined", "2026-12-01T10:01:00Z"))
			expect(again._tag).toBe("ApprovalGone")
		})))

	it("stops a declined run at the approval", () =>
		sample(Effect.gen(function* () {
			const workflows = yield* Workflows
			const [first] = (yield* workflows.approvals).filter((a) => a.state._tag === "Pending")
			yield* workflows.decide(first!.id, "declined", "2026-12-01T10:00:00Z")
			const record = yield* workflows.run("deal-invoice", first!.run)
			expect([record?.run.status, record?.run.statusLabel]).toEqual(["stopped", "Declined"])
			expect(record?.steps.slice(3).map((s) => [s.status, s.reason])).toEqual([["skipped", "the approver declined"], ["skipped", "the approver declined"]])
		})))
})
