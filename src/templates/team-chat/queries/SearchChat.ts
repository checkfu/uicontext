import { Query } from "effect/ui"
import { Schema } from "effect"
import { MessagesTag, SearchResults } from "../domain/Chat.ts"
import { Chat } from "../services/Chat.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Reads } from "../../shared/Reload.ts"

/** Messages, files, channels and people that match a query with its scopes (`from:`, `in:`, `has:file`). */
export class SearchChat extends Query.Service<SearchChat>()("team-chat/SearchChat", {
	args: { query: Schema.String },
	success: SearchResults,
	error: Unreachable,
	staleTime: "30 seconds",
	tags: [Reads, MessagesTag],
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => ({ query }) => chat.search(query)))
}
