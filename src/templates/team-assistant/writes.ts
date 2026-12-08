import { Command } from "effect/ui"
import { Schema } from "effect"
import { AssistantSettings, ChannelNotFound, MessagesTag, SettingsTag, TeamRefused } from "./domain/Team.ts"
import { Team } from "./services/Team.ts"

// The writes both hosts make, over the template's service. Each answers with the service's own
// result; a page or a screen maps it to its message with `Command.match` or `Command.map`.

/** What a post carries: its channel, its id, its words and when. */
export const PostArgs = { channel: Schema.String, id: Schema.String, body: Schema.String, at: Schema.String }

/** Posts the person's message to a channel. */
export class PostMessage extends Command.Service<PostMessage>()("team-assistant/PostMessage", {
	args: PostArgs,
	error: ChannelNotFound,
	mode: "queue",
	invalidates: () => [MessagesTag],
}) {
	static readonly layer = this.toLayer(Team.useSync((team) => (post) => team.post(post)))
}

/** Replies in a thread; Scout answers there when it's mentioned. */
export class PostReply extends Command.Service<PostReply>()("team-assistant/PostReply", {
	args: { ...PostArgs, parent: Schema.String },
	error: ChannelNotFound,
	mode: "queue",
	invalidates: () => [MessagesTag],
}) {
	static readonly layer = this.toLayer(Team.useSync((team) => (reply) => team.reply(reply)))
}

/** Adds the person's reaction to a message (`on`), or takes it back. */
export class React extends Command.Service<React>()("team-assistant/React", {
	args: { message: Schema.String, emoji: Schema.String, on: Schema.Boolean },
	mode: "queue",
	invalidates: () => [MessagesTag],
}) {
	static readonly layer = this.toLayer(Team.useSync((team) => (reaction) => team.react(reaction)))
}

/** Hides a message only the person can see. */
export class DismissMessage extends Command.Service<DismissMessage>()("team-assistant/DismissMessage", {
	args: { message: Schema.String },
	invalidates: () => [MessagesTag],
}) {
	static readonly layer = this.toLayer(Team.useSync((team) => ({ message }) => team.dismiss(message)))
}

/** Answers the approval a message holds; `id` names what Scout posts after. */
export class AnswerApproval extends Command.Service<AnswerApproval>()("team-assistant/AnswerApproval", {
	args: { message: Schema.String, digest: Schema.String, choice: Schema.String, id: Schema.String, at: Schema.String },
	error: TeamRefused,
	invalidates: () => [MessagesTag],
}) {
	static readonly layer = this.toLayer(Team.useSync((team) => (answer) => team.answer(answer)))
}

/** Saves Scout's name, instructions and switches together. */
export class SaveSettings extends Command.Service<SaveSettings>()("team-assistant/SaveSettings", {
	args: AssistantSettings.fields,
	success: AssistantSettings,
	error: TeamRefused,
	mode: "queue",
	invalidates: () => [SettingsTag],
}) {
	static readonly layer = this.toLayer(Team.useSync((team) => (settings) => team.saveSettings(settings)))
}
