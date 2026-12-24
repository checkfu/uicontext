import { Query } from "effect/ui"
import { Schema } from "effect"
import { TemplatesTag, WorkflowTemplate } from "../domain/Workflow.ts"
import { Workflows } from "../services/Workflows.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Reads } from "../../shared/Reload.ts"

/** Workflows to start from, for the templates gallery. */
export class ListTemplates extends Query.Service<ListTemplates>()("automation-builder/ListTemplates", {
	success: Schema.Array(WorkflowTemplate),
	error: Unreachable,
	staleTime: "5 minutes",
	tags: [Reads, TemplatesTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => () => workflows.templates))
}
