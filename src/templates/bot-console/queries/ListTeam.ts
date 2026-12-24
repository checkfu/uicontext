import { Command, Component, Query } from "effect/ui"
import { Effect, Schema } from "effect"
import { BotTeam } from "../domain/Bot.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Bots } from "../services/Bots.ts"
import { Reads } from "../../shared/Reload.ts"

export const TeamTag = Query.Tag("bot-console/team")

/** Who has a seat on a bot, and whether the company can find it. */
export class ListTeam extends Query.Service<ListTeam>()("bot-console/ListTeam", {
	args: { bot: Schema.String },
	success: BotTeam,
	error: Unreachable,
	staleTime: "30 seconds",
	tags: [Reads, TeamTag],
}) {
	static readonly layer = this.toLayer(Bots.useSync((bots) => ({ bot }) => bots.team(bot)))
}

/** Reads a bot's team again, as after a failed load. */
export const ReloadTeam = Command.make("bot-console/ReloadTeam", { args: { bot: Schema.String } }, ({ bot }) => Effect.as(ListTeam.invalidate({ bot }), Component.noop))
