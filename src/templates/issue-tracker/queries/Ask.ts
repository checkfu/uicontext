import { Command, Component, Query } from "effect/ui"
import { Effect, Schema } from "effect"
import { AskChange, AskChat, AskQuestion, AskTag } from "../domain/Ask.ts"
import { CreditsTag } from "../domain/Credits.ts"
import { IssueRefused, IssuesTag } from "../domain/Issue.ts"
import { Ask } from "../services/Ask.ts"
import { Unreachable } from "../../shared/sample.ts"

/** The reader's chats, newest first: Ask's history, and the chat on screen. */
export class ListChats extends Query.Service<ListChats>()("issue-tracker/ListChats", {
	success: Schema.Array(AskChat),
	error: Unreachable,
	staleTime: "30 seconds",
	tags: [AskTag],
}) {
	static readonly layer = this.toLayer(Ask.useSync((ask) => () => ask.chats))
}

/** Asks a question; answers with the chat's id. */
export class AskWorkspace extends Command.Service<AskWorkspace>()("issue-tracker/AskWorkspace", {
	args: AskQuestion.fields,
	success: Schema.String,
	error: IssueRefused,
	invalidates: () => [AskTag, CreditsTag],
}) {
	static readonly layer = this.toLayer(Ask.useSync((ask) => (question) => ask.ask(question)))
}

/** Confirms or declines a proposed change, rates an answer, deletes a chat. */
export class ChangeChat extends Command.Service<ChangeChat>()("issue-tracker/ChangeChat", {
	args: { change: AskChange },
	error: IssueRefused,
	invalidates: ({ change }) => (change._tag === "Answer" ? [AskTag, IssuesTag] : [AskTag]),
}) {
	static readonly layer = this.toLayer(Ask.useSync((ask) => ({ change }) => ask.change(change)))
}

/** Asks for the chats again: Try again after a failed load. */
export const ReloadChats = Command.make("issue-tracker/ReloadChats", {}, () => Effect.as(ListChats.invalidate(), Component.noop))
