import { Query } from "effect/ui"
import { Schema } from "effect"
import { AuditEntry } from "../../../domain/Audit.ts"
import { ConnectionsTag, RunsTag, TriggerEntry, WorkflowsTag, Workspace, WorkspaceTag } from "../domain/Workflow.ts"
import { Workflows } from "../services/Workflows.ts"
import { Unreachable } from "../../shared/sample.ts"

/** Whether every workflow is paused, by whom and why. */
export class GetWorkspace extends Query.Service<GetWorkspace>()("automation-builder/GetWorkspace", {
	success: Workspace,
	error: Unreachable,
	staleTime: "30 seconds",
	tags: [WorkspaceTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => () => workflows.workspace))
}

/** Every workflow's trigger, where it listens and when it last fired. */
export class ListTriggers extends Query.Service<ListTriggers>()("automation-builder/ListTriggers", {
	success: Schema.Array(TriggerEntry),
	error: Unreachable,
	staleTime: "30 seconds",
	tags: [WorkflowsTag, RunsTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => () => workflows.triggers))
}

/** Who changed what in the workspace, newest first. */
export class ListAudit extends Query.Service<ListAudit>()("automation-builder/ListAudit", {
	success: Schema.Array(AuditEntry),
	error: Unreachable,
	staleTime: "30 seconds",
	tags: [WorkflowsTag, RunsTag, ConnectionsTag, WorkspaceTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => () => workflows.audit))
}
