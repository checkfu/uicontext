import { Command, Query } from "effect/ui"
import { Schema } from "effect"
import { MemoryRefused, MemoryTag, WorkflowMemory } from "../domain/Memory.ts"
import { WorkflowsTag } from "../domain/Workflow.ts"
import { Workflows } from "../services/Workflows.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Reads } from "../../shared/Reload.ts"

/** What agent steps remember, one set of notes per workflow. */
export class GetMemory extends Query.Service<GetMemory>()("automation-builder/GetMemory", {
	success: Schema.Array(WorkflowMemory),
	error: Unreachable,
	staleTime: "1 minute",
	tags: [Reads, MemoryTag, WorkflowsTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => () => workflows.memory))
}

/** Deletes one note, or every note of a workflow when `note` is left out. */
export class ForgetNotes extends Command.Service<ForgetNotes>()("automation-builder/ForgetNotes", {
	args: { workflow: Schema.String, note: Schema.optional(Schema.String) },
	error: MemoryRefused,
	invalidates: () => [MemoryTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => ({ workflow, note }) => workflows.forgetNotes(workflow, note)))
}
