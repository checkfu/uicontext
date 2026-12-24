import { Command, Query } from "effect/ui"
import { Schema } from "effect"
import { AskTag, AskThread, ChatRefused, ConversationNotFound, MessagesTag, SavedTag, ToolsTag, WorkspaceTag } from "../domain/Chat.ts"
import { Chat } from "../services/Chat.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Reads } from "../../shared/Reload.ts"

// Asking the assistant beside a conversation: what was asked and answered there, a new question,
// and the reader's answer to what it offered (confirm, decline, or undo one that happened).

export class GetAsk extends Query.Service<GetAsk>()("team-chat/GetAsk", {
	args: { conversation: Schema.String },
	success: AskThread,
	error: Schema.Union([ConversationNotFound, Unreachable]),
	staleTime: "30 seconds",
	tags: [Reads, AskTag],
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => ({ conversation }) => chat.askThread(conversation)))
}

export class AskAbout extends Command.Service<AskAbout>()("team-chat/AskAbout", {
	args: { conversation: Schema.String, parent: Schema.NullOr(Schema.String), question: Schema.String, at: Schema.String },
	error: ChatRefused,
	invalidates: () => [AskTag],
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => (ask) => chat.ask(ask)))
}

/** A confirmed offer happens (a post, a reminder, a list item), so what it touches reads again. */
export class AnswerAsk extends Command.Service<AnswerAsk>()("team-chat/AnswerAsk", {
	args: { conversation: Schema.String, changes: Schema.Array(Schema.String), answer: Schema.Literals(["accept", "dismiss", "undo"]), at: Schema.String },
	error: ChatRefused,
	invalidates: () => [AskTag, MessagesTag, WorkspaceTag, SavedTag, ToolsTag],
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => (answer) => chat.answerAsk(answer)))
}
