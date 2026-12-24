import { Command, Component, Query } from "effect/ui"
import { Effect, Schema } from "effect"
import { BotSecret } from "../domain/Bot.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Bots } from "../services/Bots.ts"
import { Reads } from "../../shared/Reload.ts"

export const SecretsTag = Query.Tag("bot-console/secrets")

/** The secrets and website logins a bot uses, by name and site; never their values. */
export class ListSecrets extends Query.Service<ListSecrets>()("bot-console/ListSecrets", {
	args: { bot: Schema.String },
	success: Schema.Array(BotSecret),
	error: Unreachable,
	staleTime: "30 seconds",
	tags: [Reads, SecretsTag],
}) {
	static readonly layer = this.toLayer(Bots.useSync((bots) => ({ bot }) => bots.secrets(bot)))
}

/** Reads a bot's secrets again, as after a failed load. */
export const ReloadSecrets = Command.make("bot-console/ReloadSecrets", { args: { bot: Schema.String } }, ({ bot }) => Effect.as(ListSecrets.invalidate({ bot }), Component.noop))
