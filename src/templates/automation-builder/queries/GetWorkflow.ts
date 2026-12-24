import { Query } from "effect/ui"
import { Schema } from "effect"
import { Workflow, WorkflowNotFound, WorkflowsTag } from "../domain/Workflow.ts"
import { Workflows } from "../services/Workflows.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Reads } from "../../shared/Reload.ts"

/** One workflow with its steps. */
export class GetWorkflow extends Query.Service<GetWorkflow>()("automation-builder/GetWorkflow", {
	args: { id: Schema.String },
	success: Workflow,
	error: Schema.Union([WorkflowNotFound, Unreachable]),
	staleTime: "30 seconds",
	tags: [Reads, WorkflowsTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => ({ id }) => workflows.get(id)))
}
