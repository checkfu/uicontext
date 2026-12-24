import { Query } from "effect/ui"
import { Schema } from "effect"
import { MessagesTag, UnreadGroup, WorkspaceTag } from "../domain/Chat.ts"
import { Chat } from "../services/Chat.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Reads } from "../../shared/Reload.ts"

/** Every conversation with something unread, in the sidebar's order, and the unread messages. */
export class GetUnreads extends Query.Service<GetUnreads>()("team-chat/GetUnreads", {
	success: Schema.Array(UnreadGroup),
	error: Unreachable,
	staleTime: "30 seconds",
	tags: [Reads, MessagesTag, WorkspaceTag],
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => () => chat.unreads))
}
