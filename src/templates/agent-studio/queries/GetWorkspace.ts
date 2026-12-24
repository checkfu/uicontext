import { Query } from "effect/ui"
import { Schema } from "effect"
import { Workspace, WorkspaceNotFound } from "../domain/Workspace.ts"
import { Workspaces } from "../services/Workspaces.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Reads } from "../../shared/Reload.ts"

/** One workspace, live: its turns, changes, terminal and checks as the agent changes them. */
export class GetWorkspace extends Query.StreamService<GetWorkspace>()("agent-studio/GetWorkspace", {
	args: { id: Schema.String },
	success: Workspace,
	error: Schema.Union([WorkspaceNotFound, Unreachable]),
	tags: [Reads],
}) {
	static readonly layer = this.toLayer(Workspaces.useSync((workspaces) => ({ id }) => workspaces.watch(id)))
}
