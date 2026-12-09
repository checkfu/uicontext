import { Command } from "effect/ui"
import { Effect, Schema } from "effect"
import { Bots } from "../services/Bots.ts"

// The person clicked or typed on a bot's screen they hold: their quiet time starts again, on either host.
// Nothing to show when it fails: the screen has gone back already, and the view follows the session.

export class KeepControl extends Command.Service<KeepControl>()("bot-console/KeepControl", {
	args: { bot: Schema.String },
}) {
	static readonly layer = this.toLayer(Bots.useSync((bots) => ({ bot }) =>
		bots.keepControl === undefined ? Effect.void : bots.keepControl(bot).pipe(Effect.ignore)))
}
