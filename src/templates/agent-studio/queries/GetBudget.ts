import { Query } from "effect/ui"
import { Effect, Schema } from "effect"
import { Budget } from "../domain/Workspace.ts"
import { Workspaces } from "../services/Workspaces.ts"
import { Reads } from "../../shared/Reload.ts"

/** What the agents may spend, or null when the runner sets no budget: the usage page hides its meter. */
export class GetBudget extends Query.Service<GetBudget>()("agent-studio/GetBudget", {
	success: Schema.NullOr(Budget),
	staleTime: "5 minutes",
	tags: [Reads],
}) {
	static readonly layer = this.toLayer(Workspaces.useSync((ws) => () => ws.budget ?? Effect.succeed(null)))
}
