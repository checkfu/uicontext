import { Command } from "effect/ui"
import { Effect, Schema } from "effect"
import { Repo, WorkspaceRefused } from "../domain/Workspace.ts"
import { Workspaces } from "../services/Workspaces.ts"
import { GetSettings } from "./GetSettings.ts"
import { ListHostRepos } from "./ListHostRepos.ts"
import { ListRepos } from "./ListRepos.ts"

/** Connects a code host repository so workspaces can start in it; then reads the repositories again. */
export class ConnectRepo extends Command.Service<ConnectRepo>()("agent-studio/ConnectRepo", {
	args: { name: Schema.String },
	success: Repo,
	error: WorkspaceRefused,
	mode: "queue",
}) {
	static readonly layer = this.toLayer(Workspaces.useSync((ws) => ({ name }) =>
		ws.connectRepo === undefined ? Effect.fail(new WorkspaceRefused({ reason: "This runner can’t connect repositories." }))
			: ws.connectRepo(name).pipe(Effect.tap(() => Effect.all([ListRepos.invalidate(), ListHostRepos.invalidate(), GetSettings.invalidate()], { discard: true })))))
}
