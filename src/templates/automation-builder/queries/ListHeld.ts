import { Query } from "effect/ui"
import { Schema } from "effect"
import { HeldRun, RunsTag, WorkflowNotFound } from "../domain/Workflow.ts"
import { Workflows } from "../services/Workflows.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Reads } from "../../shared/Reload.ts"

/** Events a workflow kept instead of running, oldest first. */
export class ListHeld extends Query.Service<ListHeld>()("automation-builder/ListHeld", {
	args: { id: Schema.String },
	success: Schema.Array(HeldRun),
	error: Schema.Union([WorkflowNotFound, Unreachable]),
	staleTime: "30 seconds",
	tags: [Reads, RunsTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => ({ id }) => workflows.held(id)))
}
