import { Command } from "effect/ui"
import { Schema } from "effect"
import { RunSummary } from "../../../domain/Run.ts"
import { RunsTag, WorkflowNotFound, WorkflowsTag } from "../domain/Workflow.ts"
import { Workflows } from "../services/Workflows.ts"

// The writes the phone's screens make, over the same `Workflows` service as the browser's. Each
// answers with the service's own result; a screen maps it to its message with `Command.match`.

/** Runs the whole workflow once as a test; the new run comes back. */
export class TestWorkflow extends Command.Service<TestWorkflow>()("automation-builder/native/TestWorkflow", {
	args: { id: Schema.String, at: Schema.String },
	success: RunSummary,
	error: WorkflowNotFound,
	invalidates: () => [RunsTag, WorkflowsTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => ({ id, at }) => workflows.test(id, at)))
}

/** Tests every AI step that has test cases; how each model did comes back. */
export class RunCases extends Command.Service<RunCases>()("automation-builder/native/RunCases", {
	args: { id: Schema.String, at: Schema.String },
	success: Schema.String,
	error: WorkflowNotFound,
	invalidates: () => [WorkflowsTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => ({ id, at }) => workflows.runCases(id, at)))
}

/** Runs a failed run again from the step that failed, with the current steps. */
export class ReplayRun extends Command.Service<ReplayRun>()("automation-builder/native/ReplayRun", {
	args: { id: Schema.String, run: Schema.String, at: Schema.String },
	success: Schema.Array(RunSummary),
	error: WorkflowNotFound,
	invalidates: () => [RunsTag, WorkflowsTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => ({ id, run, at }) => workflows.replay(id, [run], "failed", at)))
}
