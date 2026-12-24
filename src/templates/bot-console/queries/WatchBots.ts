import { Query } from "effect/ui"
import { Schema } from "effect"
import { Bot, Group, Report, Routine } from "../domain/Bot.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Bots } from "../services/Bots.ts"
import { Reads } from "../../shared/Reload.ts"

// The live lists every page reads: bots, groups, routines and reports. Each pushes its changes as they
// happen, so a report written in one conversation shows on Today and in the schedule at once.

/** Every bot, newest activity first: each status line and face as it changes. */
export class WatchBots extends Query.StreamService<WatchBots>()("bot-console/WatchBots", {
	success: Schema.Array(Bot),
	error: Unreachable,
	tags: [Reads],
}) {
	static readonly layer = this.toLayer(Bots.useSync((bots) => () => bots.bots))
}

/** Every group conversation. */
export class WatchGroups extends Query.StreamService<WatchGroups>()("bot-console/WatchGroups", {
	success: Schema.Array(Group),
	error: Unreachable,
	tags: [Reads],
}) {
	static readonly layer = this.toLayer(Bots.useSync((bots) => () => bots.groups))
}

/** Every routine of every bot: one made from a chat shows up at once. */
export class WatchRoutines extends Query.StreamService<WatchRoutines>()("bot-console/WatchRoutines", {
	success: Schema.Array(Routine),
	error: Unreachable,
	tags: [Reads],
}) {
	static readonly layer = this.toLayer(Bots.useSync((bots) => () => bots.routines))
}

/** Every card waiting on the person, across bots: what Today lists under Needs input. */
export class WatchWaiting extends Query.StreamService<WatchWaiting>()("bot-console/WatchWaiting", {
	success: Schema.Array(Schema.Struct({ bot: Schema.String, entry: Schema.String, title: Schema.String, at: Schema.String })),
	error: Unreachable,
	tags: [Reads],
}) {
	static readonly layer = this.toLayer(Bots.useSync((bots) => () => bots.waiting))
}

/** Every report, newest first. */
export class WatchReports extends Query.StreamService<WatchReports>()("bot-console/WatchReports", {
	success: Schema.Array(Report),
	error: Unreachable,
	tags: [Reads],
}) {
	static readonly layer = this.toLayer(Bots.useSync((bots) => () => bots.reports))
}
