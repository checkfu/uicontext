import { Command } from "effect/ui"
import { Schema } from "effect"
import { Bot, BotDraft, BotNotFound, BotRefused } from "../domain/Bot.ts"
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

/** Marks a bot's conversation read as it opens. */
export class MarkBotRead extends Command.Service<MarkBotRead>()("bot-console/native/MarkBotRead", { args: { bot: Schema.String } }) {
	static readonly layer = this.toLayer(Bots.useSync((bots) => ({ bot }) => bots.markRead(bot)))
}

/** Marks a report read as it opens. */
export class MarkReportRead extends Command.Service<MarkReportRead>()("bot-console/native/MarkReportRead", { args: { report: Schema.String } }) {
	static readonly layer = this.toLayer(Bots.useSync((bots) => ({ report }) => bots.markReportRead(report)))
}

/** Turns a routine on or off, or runs it now. */
export class ChangeRoutine extends Command.Service<ChangeRoutine>()("bot-console/native/ChangeRoutine", {
	args: { routine: Schema.String, change: Schema.Literals(["on", "off", "run"]) },
	error: BotRefused,
}) {
	static readonly layer = this.toLayer(Bots.useSync((bots) => ({ routine, change }) =>
		change === "run" ? bots.runRoutine(routine) : bots.setRoutineActive(routine, change === "on")))
}

/** Makes a bot from a checked draft. */
export class CreateBot extends Command.Service<CreateBot>()("bot-console/native/CreateBot", {
	args: { draft: BotDraft },
	success: Bot,
	error: BotRefused,
}) {
	static readonly layer = this.toLayer(Bots.useSync((bots) => ({ draft }) => bots.create(draft)))
}
