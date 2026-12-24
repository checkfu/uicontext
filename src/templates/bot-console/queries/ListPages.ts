import { Command, Component, Query } from "effect/ui"
import { Effect, Schema } from "effect"
import { KeptPage } from "../domain/Bot.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Bots } from "../services/Bots.ts"
import { Reads } from "../../shared/Reload.ts"

export const PagesTag = Query.Tag("bot-console/pages")

/** The pages bots build and keep, newest first. */
export class ListPages extends Query.Service<ListPages>()("bot-console/ListPages", {
	args: {},
	success: Schema.Array(KeptPage),
	error: Unreachable,
	staleTime: "30 seconds",
	tags: [Reads, PagesTag],
}) {
	static readonly layer = this.toLayer(Bots.useSync((bots) => () => bots.pages))
}

/** Reads the pages again, as after a failed load. */
export const ReloadPages = Command.make("bot-console/ReloadPages", { args: {} }, () => Effect.as(ListPages.invalidate({}), Component.noop))
