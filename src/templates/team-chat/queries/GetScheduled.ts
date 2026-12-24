import { Query } from "effect/ui"
import { Schema } from "effect"
import { MessagesTag, ScheduledMessage, ScheduledTag } from "../domain/Chat.ts"
import { Chat } from "../services/Chat.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Reads } from "../../shared/Reload.ts"

/** The reader's messages waiting to send, soonest first. */
export class GetScheduled extends Query.Service<GetScheduled>()("team-chat/GetScheduled", {
	success: Schema.Array(ScheduledMessage),
	error: Unreachable,
	staleTime: "30 seconds",
	tags: [Reads, ScheduledTag, MessagesTag],
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => () => chat.scheduled))
}
