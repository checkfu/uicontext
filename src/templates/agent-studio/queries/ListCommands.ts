import { Query } from "effect/ui"
import { Effect, Schema } from "effect"
import { Workspaces } from "../services/Workspaces.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Reads } from "../../shared/Reload.ts"

/** The slash commands a repository's composer offers: its saved prompts, and the runner's own. */
export class ListCommands extends Query.Service<ListCommands>()("agent-studio/ListCommands", {
	args: { repo: Schema.String },
	success: Schema.Array(Schema.Struct({ name: Schema.String, description: Schema.optional(Schema.String) })),
	error: Unreachable,
	staleTime: "1 minute",
	tags: [Reads],
}) {
	static readonly layer = this.toLayer(Workspaces.useSync((ws) => ({ repo }) => ws.commands === undefined ? Effect.succeed([]) : ws.commands(repo)))
}
