import { Query } from "effect/ui"
import { Schema } from "effect"
import { Workspace } from "../domain/Workspace.ts"
import { Workspaces } from "../services/Workspaces.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Reads } from "../../shared/Reload.ts"

/** Every workspace, live: the sidebar's rows move as the agents work. */
export class ListWorkspaces extends Query.StreamService<ListWorkspaces>()("agent-studio/ListWorkspaces", {
	success: Schema.Array(Workspace),
	error: Unreachable,
	tags: [Reads],
}) {
	static readonly layer = this.toLayer(Workspaces.useSync((workspaces) => () => workspaces.list))
}
