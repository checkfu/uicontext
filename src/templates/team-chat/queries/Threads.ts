import { Command, Query } from "effect/ui"
import { Schema } from "effect"
import { MessagesTag, ThreadSummary, WorkspaceTag } from "../domain/Chat.ts"
import { Chat } from "../services/Chat.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Reads } from "../../shared/Reload.ts"

/** The threads the reader follows, newest reply first, with how many replies they haven't read. */
export class GetThreads extends Query.Service<GetThreads>()("team-chat/GetThreads", {
	success: Schema.Array(ThreadSummary),
	error: Unreachable,
	staleTime: "30 seconds",
	tags: [Reads, MessagesTag, WorkspaceTag],
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => () => chat.threads))
}

/** Reads one followed thread. */
export class ReadThread extends Command.Service<ReadThread>()("team-chat/ReadThread", {
	args: { parent: Schema.String }, invalidates: () => [WorkspaceTag, MessagesTag],
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => (thread) => chat.markThreadRead(thread)))
}

/** Reads every thread the reader follows. */
export class ReadAllThreads extends Command.Service<ReadAllThreads>()("team-chat/ReadAllThreads", { invalidates: () => [WorkspaceTag, MessagesTag] }) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => () => chat.markAllThreadsRead))
}
