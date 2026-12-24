import { Command, Component, Query } from "effect/ui"
import { Effect, Schema } from "effect"
import { Unreachable } from "../../shared/sample.ts"
import { Budgets } from "../budgets.ts"
import { BotRefused } from "../domain/Bot.ts"
import { Bots } from "../services/Bots.ts"
import { Reads } from "../../shared/Reload.ts"

export const BudgetsTag = Query.Tag("bot-console/budgets")

/** This month's budgets: the team's and each bot's, with what running turns hold. */
export class GetBudgets extends Query.Service<GetBudgets>()("bot-console/GetBudgets", {
	success: Budgets,
	error: Unreachable,
	staleTime: "1 minute",
	tags: [Reads, BudgetsTag],
}) {
	static readonly layer = this.toLayer(Bots.useSync((bots) => () => bots.budgets))
}

/** Sets a monthly limit, or removes it with null; no bot is the team's. */
export class SetLimit extends Command.Service<SetLimit>()("bot-console/SetLimit", {
	args: { bot: Schema.NullOr(Schema.String), limit: Schema.NullOr(Schema.Number) },
	error: BotRefused,
	invalidates: () => [BudgetsTag],
}) {
	static readonly layer = this.toLayer(Bots.useSync((bots) => ({ bot, limit }) => bots.setLimit(bot, limit)))
}

/** Reads the budgets again, as after a failed load. */
export const ReloadBudgets = Command.make("bot-console/ReloadBudgets", {}, () => Effect.as(GetBudgets.invalidate(), Component.noop))
