import { Query } from "effect/ui"
import { Effect, Schema } from "effect"
import { WorkspaceNotFound } from "../domain/Workspace.ts"
import { Workspaces } from "../services/Workspaces.ts"
import { Reads } from "../../shared/Reload.ts"

/** Every path in a workspace's worktree, or null when the runner can't list them. */
export class ListFiles extends Query.Service<ListFiles>()("agent-studio/ListFiles", {
	// `touched` changes when the agent adds a file, so the list is read again
	args: { id: Schema.String, touched: Schema.Number },
	success: Schema.NullOr(Schema.Struct({ paths: Schema.Array(Schema.String), truncated: Schema.Boolean })),
	error: WorkspaceNotFound,
	staleTime: "1 minute",
	tags: [Reads],
}) {
	static readonly layer = this.toLayer(Workspaces.useSync((ws) => ({ id }) => ws.listFiles === undefined ? Effect.succeed(null) : ws.listFiles(id)))
}

/** One file's text in a workspace's worktree. */
export class ReadFile extends Query.Service<ReadFile>()("agent-studio/ReadFile", {
	args: { id: Schema.String, path: Schema.String },
	success: Schema.String,
	error: Schema.String,
	staleTime: "30 seconds",
	tags: [Reads],
}) {
	static readonly layer = this.toLayer(Workspaces.useSync((ws) => ({ id, path }) => ws.readFile === undefined
		? Effect.fail("This runner can’t open files.")
		: ws.readFile({ id, path }).pipe(Effect.mapError((e) => (e._tag === "WorkspaceNotFound" ? "This workspace no longer exists." : e.reason)))))
}
