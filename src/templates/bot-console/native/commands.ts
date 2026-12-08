import { Command } from "effect/ui"
import { Schema } from "effect"
import { BotNotFound, BotRefused } from "../domain/Bot.ts"
import { Bots } from "../services/Bots.ts"

// The writes the phone's screens make, over the same `Bots` service as the browser's. Each answers
// with the service's own result; a screen maps it to its message with `Command.match`. The lists
// are live streams, so a change shows without asking for them again.

/** Messages a bot; it answers in its conversation. */
export class MessageBot extends Command.Service<MessageBot>()("bot-console/native/MessageBot", {
	args: { bot: Schema.String, text: Schema.String, mentions: Schema.Array(Schema.String) },
	error: Schema.Union([BotRefused, BotNotFound]),
}) {
	static readonly layer = this.toLayer(Bots.useSync((bots) => ({ bot, text, mentions }) => bots.send(bot, text, mentions)))
}

/** Stops the reply a bot is writing. */
export class StopReply extends Command.Service<StopReply>()("bot-console/native/StopReply", { args: { bot: Schema.String } }) {
	static readonly layer = this.toLayer(Bots.useSync((bots) => ({ bot }) => bots.stop(bot)))
}

/** Answers a card that waits on the person: approve, not now. */
export class AnswerAction extends Command.Service<AnswerAction>()("bot-console/native/AnswerAction", {
	args: { bot: Schema.String, entry: Schema.String, choice: Schema.String },
	error: BotRefused,
}) {
	static readonly layer = this.toLayer(Bots.useSync((bots) => ({ bot, entry, choice }) => bots.answer(bot, entry, choice)))
}

/** Takes the bot's computer for the person, or hands it back to the bot. */
export class ChangeControl extends Command.Service<ChangeControl>()("bot-console/native/ChangeControl", {
	args: { bot: Schema.String, who: Schema.Literals(["person", "agent"]) },
	error: Schema.Union([BotNotFound, BotRefused]),
}) {
	static readonly layer = this.toLayer(Bots.useSync((bots) => ({ bot, who }) => bots.control(bot, who)))
}

/** Marks a bot's conversation read as it opens. */
export class MarkBotRead extends Command.Service<MarkBotRead>()("bot-console/native/MarkBotRead", { args: { bot: Schema.String } }) {
	static readonly layer = this.toLayer(Bots.useSync((bots) => ({ bot }) => bots.markRead(bot)))
}

