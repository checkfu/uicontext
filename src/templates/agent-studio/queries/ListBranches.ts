import { Query } from "effect/ui"
import { Effect, Schema } from "effect"
import { Workspaces } from "../services/Workspaces.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Reads } from "../../shared/Reload.ts"

export const BranchRow = Schema.Struct({
	name: Schema.String,
	default: Schema.Boolean,
	workspace: Schema.NullOr(Schema.String),
	pullRequest: Schema.NullOr(Schema.Number),
})

/** The branches of a repository whose name holds the text typed in New workspace's branch search. */
export class ListBranches extends Query.Service<ListBranches>()("agent-studio/ListBranches", {
	args: { repo: Schema.String, query: Schema.String },
	success: Schema.Struct({ branches: Schema.Array(BranchRow), truncated: Schema.Boolean }),
	error: Unreachable,
	staleTime: "30 seconds",
	tags: [Reads],
}) {
	static readonly layer = this.toLayer(Workspaces.useSync((ws) => (input) => ws.searchBranches === undefined
		? Effect.succeed({ branches: [], truncated: false })
		: ws.searchBranches(input)))
}
