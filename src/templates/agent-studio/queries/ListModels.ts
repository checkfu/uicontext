import { Query } from "effect/ui"
import { Schema, SubscriptionRef } from "effect"
import { ModelInfo, modelsRef } from "../domain/Workspace.ts"
import { Reads } from "../../shared/Reload.ts"

/** The models an agent can run on, live: a provider's list from `setModels` replaces the sample's on every page at once. */
export class ListModels extends Query.StreamService<ListModels>()("agent-studio/ListModels", {
	success: Schema.Array(ModelInfo),
	tags: [Reads],
}) {
	static readonly layer = this.toLayer(() => SubscriptionRef.changes(modelsRef))
}
