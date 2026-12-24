import { Query } from "effect/ui"
import { Effect, Schema } from "effect"
import { RepoAction } from "../domain/Run.ts"
import { Workspaces } from "../services/Workspaces.ts"
import { Unreachable } from "../../shared/sample.ts"
import { SettingsTag } from "./GetSettings.ts"
import { Reads } from "../../shared/Reload.ts"

/** A workspace's repository actions (dev, test, lint) and which one Run runs; none when the runner keeps none. */
export class GetRepoActions extends Query.Service<GetRepoActions>()("agent-studio/GetRepoActions", {
	args: { id: Schema.String },
	success: Schema.Struct({ actions: Schema.Array(RepoAction), fallback: Schema.optional(Schema.String) }),
	error: Unreachable,
	staleTime: "1 minute",
	tags: [Reads, SettingsTag],
}) {
	static readonly layer = this.toLayer(Workspaces.useSync((ws) => ({ id }) => ws.actionsFor === undefined ? Effect.succeed({ actions: [] }) : ws.actionsFor(id)))
}
