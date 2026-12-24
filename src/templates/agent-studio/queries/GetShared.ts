import { Query } from "effect/ui"
import { Effect, Schema } from "effect"
import { SharedWorkspace } from "../domain/Share.ts"
import { WorkspaceNotFound } from "../domain/Workspace.ts"
import { Workspaces } from "../services/Workspaces.ts"
import { Reads } from "../../shared/Reload.ts"

/** What a shared link shows; not found when the link is off or the runner shares nothing. */
export class GetShared extends Query.Service<GetShared>()("agent-studio/GetShared", {
	args: { token: Schema.String },
	success: SharedWorkspace,
	error: WorkspaceNotFound,
	staleTime: "1 minute",
	tags: [Reads],
}) {
	static readonly layer = this.toLayer(Workspaces.useSync((ws) => ({ token }) => ws.sharedWorkspace === undefined ? Effect.fail(new WorkspaceNotFound({ id: token })) : ws.sharedWorkspace(token)))
}
