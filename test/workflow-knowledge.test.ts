import { Effect, Layer } from "effect"
import { describe, expect, it } from "vitest"
import { everything } from "../src/templates/automation-builder/domain/AuditLog.ts"
import { keepProblem, MAX_FILE, readsLabel } from "../src/templates/automation-builder/domain/Knowledge.ts"
import { Workflows } from "../src/templates/automation-builder/services/Workflows.ts"
import { SampleLatency } from "../src/templates/shared/sample.ts"

// Knowledge files: the library AI steps answer from, within 5 MB a file and 50 files.

const run = <A, E>(effect: Effect.Effect<A, E, Workflows>) =>
	Effect.runPromise(effect.pipe(Effect.provide(Workflows.sample.pipe(Layer.provide(Layer.succeed(SampleLatency, 0))))))

describe("knowledge files", () => {
	it("keeps documents and text within the limits, once each", () => {
		const shelf = [{ id: "a", name: "Policy.pdf", size: 10, added: "2026-11-01T00:00:00Z", reads: 0 }]
		expect(keepProblem(shelf, { name: "Notes.md", size: 200 })).toBeUndefined()
		expect(keepProblem(shelf, { name: "photo.png", size: 200 })).toContain("isn’t PDF")
		expect(keepProblem(shelf, { name: "Big.pdf", size: MAX_FILE + 1 })).toContain("over 5 MB")
		expect(keepProblem(shelf, { name: "Empty.txt", size: 0 })).toContain("empty")
		expect(keepProblem(shelf, { name: "Policy.pdf", size: 20 })).toContain("already have")
		expect(keepProblem(Array.from({ length: 50 }, (_, i) => ({ ...shelf[0]!, id: `${i}`, name: `${i}.pdf` })), { name: "One more.pdf", size: 1 })).toContain("Remove one first")
		expect([readsLabel(0), readsLabel(1), readsLabel(9)]).toEqual(["Not read yet", "Read by 1 run", "Read by 9 runs"])
	})

	it("adds and removes files, newest first, and logs each", () =>
		run(Effect.gen(function* () {
			const workflows = yield* Workflows
			yield* workflows.addKnowledge({ name: "Escalation contacts.md", size: 120 })
			const files = yield* workflows.knowledge
			expect(files[0]?.name).toBe("Escalation contacts.md")
			yield* workflows.removeKnowledge("kf-2")
			expect((yield* workflows.knowledge).map((f) => f.id)).not.toContain("kf-2")
			expect((yield* Effect.flip(workflows.addKnowledge({ name: "Escalation contacts.md", size: 5 }))).reason).toContain("already have")
			const audit = yield* workflows.auditExport(everything)
			expect(audit.slice(0, 2).map((e) => [e.action, e.target?.label])).toEqual([["Removed a knowledge file", "Refund policy.docx"], ["Added a knowledge file", "Escalation contacts.md"]])
		})))
})
