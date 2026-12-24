import { Effect, Layer } from "effect"
import { describe, expect, it } from "vitest"
import { everything } from "../src/templates/automation-builder/domain/AuditLog.ts"
import { memoryEntries } from "../src/templates/automation-builder/domain/Memory.ts"
import { Workflows } from "../src/templates/automation-builder/services/Workflows.ts"
import { SampleLatency } from "../src/templates/shared/sample.ts"

// What agent steps remember: one set of notes per workflow, each deleted alone or all at once.

const run = <A, E>(effect: Effect.Effect<A, E, Workflows>) =>
	Effect.runPromise(effect.pipe(Effect.provide(Workflows.sample.pipe(Layer.provide(Layer.succeed(SampleLatency, 0))))))

describe("agent memory", () => {
	it("lists notes newest first, from the agent step and run that saved them", () =>
		run(Effect.gen(function* () {
			const workflows = yield* Workflows
			const [summary] = yield* workflows.memory
			expect(summary?.title).toBe("Daily support summary")
			expect(summary?.notes.map((n) => n.id)).toEqual(["note-1", "note-2", "note-3", "note-4"])
			expect(memoryEntries(summary!)[3]?.source?.label).toBe("Read the queue, in a test")
			expect(memoryEntries(summary!)[0]?.source).toEqual({ label: "Read the queue", href: "/workflows/support-summary" })
		})))

	it("deletes one note, then the rest, and logs each", () =>
		run(Effect.gen(function* () {
			const workflows = yield* Workflows
			yield* workflows.forgetNotes("support-summary", "note-2")
			expect((yield* workflows.memory)[0]?.notes.map((n) => n.id)).toEqual(["note-1", "note-3", "note-4"])
			yield* workflows.forgetNotes("support-summary")
			expect((yield* workflows.memory)[0]?.notes).toEqual([])
			const again = yield* Effect.flip(workflows.forgetNotes("support-summary", "note-1"))
			expect(again.reason).toBe("That note is already gone.")
			const audit = yield* workflows.auditExport(everything)
			expect(audit.slice(0, 2).map((e) => e.action)).toEqual(["Deleted every agent note (3)", "Deleted an agent note"])
		})))
})
