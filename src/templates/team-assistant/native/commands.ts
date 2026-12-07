import { Command } from "effect/ui"
import { Schema } from "effect"
import { AssistantSettings, ChannelNotFound, MessagesTag, SettingsTag, TeamRefused } from "../domain/Team.ts"
import { Team } from "../services/Team.ts"

// The writes the phone's screens make, over the same `Team` service as the browser's. Each answers
// with the service's own result; a screen maps it to its message with `Command.match`.

const PostArgs = { channel: Schema.String, id: Schema.String, body: Schema.String, at: Schema.String }

/** Posts the person's message to a channel. */
export class PostMessage extends Command.Service<PostMessage>()("team-assistant/native/PostMessage", {
	args: PostArgs,
	error: ChannelNotFound,
	mode: "queue",
	invalidates: () => [MessagesTag],
}) {
	static readonly layer = this.toLayer(Team.useSync((team) => (post) => team.post(post)))
}

/** Replies in a thread; Scout answers there when it's mentioned. */
export class PostReply extends Command.Service<PostReply>()("team-assistant/native/PostReply", {
	args: { ...PostArgs, parent: Schema.String },
	error: ChannelNotFound,
	mode: "queue",
	invalidates: () => [MessagesTag],
}) {
	static readonly layer = this.toLayer(Team.useSync((team) => (reply) => team.reply(reply)))
}

/** Hides a message only the person can see. */
export class DismissMessage extends Command.Service<DismissMessage>()("team-assistant/native/DismissMessage", {
	args: { message: Schema.String },
	invalidates: () => [MessagesTag],
}) {
	static readonly layer = this.toLayer(Team.useSync((team) => ({ message }) => team.dismiss(message)))
}

/** Answers the approval a message holds; `id` names what Scout posts after. */
export class AnswerApproval extends Command.Service<AnswerApproval>()("team-assistant/native/AnswerApproval", {
	args: { message: Schema.String, digest: Schema.String, choice: Schema.String, id: Schema.String, at: Schema.String },
	error: TeamRefused,
	invalidates: () => [MessagesTag],
}) {
	static readonly layer = this.toLayer(Team.useSync((team) => (answer) => team.answer(answer)))
}

/** Saves Scout's name, instructions and switches together. */
export class SaveSettings extends Command.Service<SaveSettings>()("team-assistant/native/SaveSettings", {
	args: AssistantSettings.fields,
	success: AssistantSettings,
	error: TeamRefused,
	mode: "queue",
	invalidates: () => [SettingsTag],
}) {
	static readonly layer = this.toLayer(Team.useSync((team) => (settings) => team.saveSettings(settings)))
}
