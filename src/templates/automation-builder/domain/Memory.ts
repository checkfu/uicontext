import { Query } from "effect/ui"
import { Schema } from "effect"
import type { MemoryEntry } from "../../../domain/Memory.ts"
import { workflowHref } from "../routes.ts"

// What agent steps remember. An agent step with "Remember across runs" on keeps short notes for its
// workflow: it reads them at the start of each run and saves or drops them as it works. People see
// every workflow's notes and delete the ones that are wrong or no longer true.

export const MemoryTag = /* @__PURE__ */ Query.Tag("automation-builder/memory")

export class MemoryRefused extends Schema.TaggedError<MemoryRefused>()("MemoryRefused", { reason: Schema.String }) {}

export const AgentNote = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	/** the step that saved it */
	step: Schema.String,
	/** saved by a test run */
	test: Schema.optional(Schema.Boolean),
	note: Schema.String,
	/** ISO 8601 */
	at: Schema.String,
})
export type AgentNote = typeof AgentNote.Type

/** One workflow's notes, newest first, with the step titles they came from. */
export const WorkflowMemory = /* @__PURE__ */ Schema.Struct({
	workflow: Schema.String,
	title: Schema.String,
	/** the agent steps that remember, by id, with their titles */
	steps: Schema.Array(Schema.Struct({ id: Schema.String, title: Schema.String })),
	notes: Schema.Array(AgentNote),
})
export type WorkflowMemory = typeof WorkflowMemory.Type

/** A workflow keeps this many notes; the oldest go first. */
export const NOTES_KEPT = 200

/** The notes as the kit's memory list shows them: each with the step and run it came from. */
export const memoryEntries = (memory: WorkflowMemory): ReadonlyArray<MemoryEntry> =>
	memory.notes.map((n) => ({
		id: n.id,
		text: n.note,
		state: "remembered",
		savedAt: n.at,
		source: {
			label: `${memory.steps.find((s) => s.id === n.step)?.title ?? "A removed step"}${n.test === true ? ", in a test" : ""}`,
			href: workflowHref(memory.workflow),
		},
	}))
