import { Command, Component, Query } from "effect/ui"
import { Effect, Schema } from "effect"
import { WorkHit } from "../domain/Bot.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Bots } from "../services/Bots.ts"
import { Reads } from "../../shared/Reload.ts"

/** Your messages and the bots' replies that match a query, across every conversation and group. */
export class SearchWork extends Query.Service<SearchWork>()("bot-console/SearchWork", {
	args: { query: Schema.String },
	success: Schema.Array(WorkHit),
	error: Unreachable,
	staleTime: "10 seconds",
	tags: [Reads],
}) {
	static readonly layer = this.toLayer(Bots.useSync((bots) => ({ query }) => bots.search(query)))
}

/** Runs a search again, as after a failed one. */
export const ReloadSearch = Command.make("bot-console/ReloadSearch", { args: { query: Schema.String } }, ({ query }) => Effect.as(SearchWork.invalidate({ query }), Component.noop))
