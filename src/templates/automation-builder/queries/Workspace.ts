import { ClientsTag } from "../domain/Clients.ts"
import { Query } from "effect/ui"
import { Schema } from "effect"
import { AuditEntry } from "../../../domain/Audit.ts"
import { ConnectionsTag, RunsTag, TemplatesTag, TriggerEntry, WorkflowsTag, Workspace, WorkspaceTag } from "../domain/Workflow.ts"
import { Workflows } from "../services/Workflows.ts"
import { Unreachable } from "../../shared/sample.ts"
import { WorkspaceMapData } from "../workspaceMap.ts"
import { MembersTag } from "../domain/Members.ts"
import { MemoryTag } from "../domain/Memory.ts"
import { KnowledgeTag } from "../domain/Knowledge.ts"
import { Reads } from "../../shared/Reload.ts"

/** Whether every workflow is paused, by whom and why. */
export class GetWorkspace extends Query.Service<GetWorkspace>()("automation-builder/GetWorkspace", {
	success: Workspace,
	error: Unreachable,
	staleTime: "30 seconds",
	tags: [Reads, WorkspaceTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => () => workflows.workspace))
}

/** Every workflow's trigger, where it listens and when it last fired. */
export class ListTriggers extends Query.Service<ListTriggers>()("automation-builder/ListTriggers", {
	success: Schema.Array(TriggerEntry),
	error: Unreachable,
	staleTime: "30 seconds",
	tags: [Reads, WorkflowsTag, RunsTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => () => workflows.triggers))
}

/** Who changed what in the workspace, newest first. */
export class ListAudit extends Query.Service<ListAudit>()("automation-builder/ListAudit", {
	success: Schema.Array(AuditEntry),
	error: Unreachable,
	staleTime: "30 seconds",
	tags: [Reads, WorkflowsTag, RunsTag, ConnectionsTag, WorkspaceTag, MembersTag, MemoryTag, KnowledgeTag, ClientsTag, TemplatesTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => () => workflows.audit))
}

/** How the workspace connects, read from every workflow's steps. */
export class GetMap extends Query.Service<GetMap>()("automation-builder/GetMap", {
	success: WorkspaceMapData,
	error: Unreachable,
	staleTime: "30 seconds",
	tags: [Reads, WorkflowsTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => () => workflows.map))
}
