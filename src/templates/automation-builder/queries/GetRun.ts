import { Query } from "effect/ui"
import { Schema } from "effect"
import { RunRecord, RunsTag } from "../domain/Workflow.ts"
import { Workflows } from "../services/Workflows.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Reads } from "../../shared/Reload.ts"

/** One run with its steps; null when the workflow has no such run. */
export class GetRun extends Query.Service<GetRun>()("automation-builder/GetRun", {
	args: { id: Schema.String, run: Schema.String },
	success: Schema.NullOr(RunRecord),
	error: Unreachable,
	staleTime: "30 seconds",
	tags: [Reads, RunsTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => ({ id, run }) => workflows.run(id, run)))
}
