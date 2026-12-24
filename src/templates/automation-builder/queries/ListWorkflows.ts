import { Query } from "effect/ui"
import { Schema } from "effect"
import { RunsTag, WorkflowsTag, WorkflowSummary } from "../domain/Workflow.ts"
import { Workflows } from "../services/Workflows.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Reads } from "../../shared/Reload.ts"

/** Every workflow, with how its runs went. */
export class ListWorkflows extends Query.Service<ListWorkflows>()("automation-builder/ListWorkflows", {
	success: Schema.Array(WorkflowSummary),
	error: Unreachable,
	staleTime: "30 seconds",
	tags: [Reads, WorkflowsTag, RunsTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => () => workflows.list))
}
