import { Query } from "effect/ui"
import { Schema } from "effect"
import { BotNotFound, GroupSession, Session } from "../domain/Bot.ts"
import { Bots } from "../services/Bots.ts"
import { Reads } from "../../shared/Reload.ts"

/** A bot's conversation and computer, live: every message, card and frame as it happens. */
export class WatchSession extends Query.StreamService<WatchSession>()("bot-console/WatchSession", {
	args: { bot: Schema.String },
	success: Session,
	error: BotNotFound,
	tags: [Reads],
}) {
	static readonly layer = this.toLayer(Bots.useSync((bots) => ({ bot }) => bots.session(bot)))
}

/** A group's conversation, live, with the bots working on a reply. */
export class WatchGroupSession extends Query.StreamService<WatchGroupSession>()("bot-console/WatchGroupSession", {
	args: { group: Schema.String },
	success: GroupSession,
	error: BotNotFound,
	tags: [Reads],
}) {
	static readonly layer = this.toLayer(Bots.useSync((bots) => ({ group }) => bots.groupSession(group)))
}
