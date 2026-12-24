import { Command, Component, Query } from "effect/ui"
import { Effect, Schema } from "effect"
import { AppAccount } from "../domain/Bot.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Bots } from "../services/Bots.ts"
import { Reads } from "../../shared/Reload.ts"

export const AccountsTag = Query.Tag("bot-console/accounts")

/** Each app a bot uses, and whether its team shares one account for it. */
export class ListAccounts extends Query.Service<ListAccounts>()("bot-console/ListAccounts", {
	args: { bot: Schema.String },
	success: Schema.Array(AppAccount),
	error: Unreachable,
	staleTime: "30 seconds",
	tags: [Reads, AccountsTag],
}) {
	static readonly layer = this.toLayer(Bots.useSync((bots) => ({ bot }) => bots.accounts(bot)))
}

/** Reads a bot's accounts again, as after a failed load. */
export const ReloadAccounts = Command.make("bot-console/ReloadAccounts", { args: { bot: Schema.String } }, ({ bot }) => Effect.as(ListAccounts.invalidate({ bot }), Component.noop))
