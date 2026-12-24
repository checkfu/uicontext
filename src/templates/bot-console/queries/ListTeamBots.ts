import { Query } from "effect/ui"
import { Schema } from "effect"
import { Bot } from "../domain/Bot.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Bots } from "../services/Bots.ts"
import { Reads } from "../../shared/Reload.ts"

export const TeamBotsTag = Query.Tag("bot-console/team-bots")

/** Bots coworkers shared with the team that you haven't added yet. */
export class ListTeamBots extends Query.Service<ListTeamBots>()("bot-console/ListTeamBots", {
	success: Schema.Array(Bot),
	error: Unreachable,
	staleTime: "30 seconds",
	tags: [Reads, TeamBotsTag],
}) {
	static readonly layer = this.toLayer(Bots.useSync((bots) => () => bots.teamBots))
}
