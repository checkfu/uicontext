import { Command } from "effect/ui"
import { Schema } from "effect"
import { NeverPublished, Workflow, WorkflowNotFound, WorkflowsTag } from "./domain/Workflow.ts"
import { Workflows } from "./services/Workflows.ts"
import { RunPolicy } from "../../domain/RunPolicy.ts"

// The writes both hosts make, over the template's service. Each answers with the service's own
// result; a page or a screen maps it to its message with `Command.match` or `Command.map`.

/** Turns a published workflow on or off. */
export class SetWorkflowOn extends Command.Service<SetWorkflowOn>()("automation-builder/SetWorkflowOn", {
	args: { id: Schema.String, on: Schema.Boolean },
	success: Workflow,
	error: Schema.Union([WorkflowNotFound, NeverPublished]),
	invalidates: () => [WorkflowsTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => ({ id, on }) => workflows.setOn(id, on)))
}

/** Keeps a workflow's run policy: retries, turning off after failures, a budget per run. */
export class SetRunPolicy extends Command.Service<SetRunPolicy>()("automation-builder/SetRunPolicy", {
	args: { id: Schema.String, policy: RunPolicy },
	success: Workflow,
	error: WorkflowNotFound,
	invalidates: () => [WorkflowsTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => ({ id, policy }) => workflows.update(id, { policy })))
}

/** Replaces a workflow's trigger address; the old one stops working. */
export class NewTriggerAddress extends Command.Service<NewTriggerAddress>()("automation-builder/NewTriggerAddress", {
	args: { id: Schema.String },
	success: Workflow,
	error: WorkflowNotFound,
	invalidates: () => [WorkflowsTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => ({ id }) => workflows.newAddress(id)))
}
