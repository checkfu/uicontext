import { Command } from "effect/ui"
import { Schema } from "effect"
import { ConnectionsTag, NeverPublished, RunsTag, Workflow, WorkflowNotFound, WorkflowsTag } from "./domain/Workflow.ts"
import { RunSummary } from "../../domain/Run.ts"
import { Connection } from "./domain/Apps.ts"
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

/** Runs one again from the start with its trigger's data changed; the new run. */
export class ReplayWithChanges extends Command.Service<ReplayWithChanges>()("automation-builder/ReplayWithChanges", {
	args: { id: Schema.String, run: Schema.String, values: Schema.Record(Schema.String, Schema.String), at: Schema.String },
	success: RunSummary,
	error: WorkflowNotFound,
	invalidates: () => [RunsTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => ({ id, run, values, at }) => workflows.replayWith(id, run, values, at)))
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

/** Signs in to an app: a new account, or `account` again when its sign-in expired. */
export class ConnectApp extends Command.Service<ConnectApp>()("automation-builder/ConnectApp", {
	args: { app: Schema.String, account: Schema.NullOr(Schema.String) },
	success: Connection,
	invalidates: () => [ConnectionsTag, WorkflowsTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => ({ app, account }) => workflows.connect(app, account)))
}

/** Signs out of an account; steps that used it need another. */
export class DisconnectAccount extends Command.Service<DisconnectAccount>()("automation-builder/DisconnectAccount", {
	args: { account: Schema.String },
	success: Schema.Void,
	invalidates: () => [ConnectionsTag, WorkflowsTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => ({ account }) => workflows.disconnect(account)))
}
