import { Query } from "effect/ui"
import { Effect, Schema } from "effect"
import { HostRepo } from "../domain/Workspace.ts"
import { Workspaces } from "../services/Workspaces.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Reads } from "../../shared/Reload.ts"

/** The code host's repositories, each marked connected or not, for "New environment…". */
export class ListHostRepos extends Query.Service<ListHostRepos>()("agent-studio/ListHostRepos", {
	success: Schema.Array(HostRepo),
	error: Unreachable,
	staleTime: "1 minute",
	tags: [Reads],
}) {
	static readonly layer = this.toLayer(Workspaces.useSync((workspaces) => () => workspaces.hostRepos ?? workspaces.repos.pipe(Effect.map((list) => list.map((r) => ({ name: r.name, connected: true }))))))
}
