import { Query } from "effect/ui"
import { Schema } from "effect"
import { Version, WorkflowNotFound, WorkflowsTag } from "../domain/Workflow.ts"
import { Workflows } from "../services/Workflows.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Reads } from "../../shared/Reload.ts"

/** A workflow's published versions, newest first. */
export class ListVersions extends Query.Service<ListVersions>()("automation-builder/ListVersions", {
	args: { id: Schema.String },
	success: Schema.Array(Version),
	error: Schema.Union([WorkflowNotFound, Unreachable]),
	staleTime: "30 seconds",
	tags: [Reads, WorkflowsTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => ({ id }) => workflows.versions(id)))
}
