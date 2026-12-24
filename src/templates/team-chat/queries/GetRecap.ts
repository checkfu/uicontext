import { Query } from "effect/ui"
import { Schema } from "effect"
import { ConversationNotFound, Recap } from "../domain/Chat.ts"
import { Chat } from "../services/Chat.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Reads } from "../../shared/Reload.ts"

/**
 * An agent's summary: of a conversation, a thread in it, or everything unread (`conversation` null).
 * It reads what's there as it's asked, so it isn't refetched as messages arrive.
 */
export class GetRecap extends Query.Service<GetRecap>()("team-chat/GetRecap", {
	args: { conversation: Schema.NullOr(Schema.String), parent: Schema.NullOr(Schema.String), asked: Schema.String },
	success: Recap,
	error: Schema.Union([ConversationNotFound, Unreachable]),
	staleTime: "1 hour",
	tags: [Reads],
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => ({ conversation, parent }) => chat.recap({ conversation, parent })))
}
