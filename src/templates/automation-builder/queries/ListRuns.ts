import { Query } from "effect/ui"
import { Schema } from "effect"
import { RunSummary } from "../../../domain/Run.ts"
import { RunsTag, WorkflowNotFound } from "../domain/Workflow.ts"
import { Workflows } from "../services/Workflows.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Reads } from "../../shared/Reload.ts"

/** A workflow's runs, newest first. */
export class ListRuns extends Query.Service<ListRuns>()("automation-builder/ListRuns", {
	args: { id: Schema.String },
	success: Schema.Array(RunSummary),
	error: Schema.Union([WorkflowNotFound, Unreachable]),
	staleTime: "30 seconds",
	tags: [Reads, RunsTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => ({ id }) => workflows.runs(id)))
}
