import { Query } from "effect/ui"
import { ChatList, ChatsTag } from "../domain/Chat.ts"
import { Chats } from "../services/Chats.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Reads } from "../../shared/Reload.ts"

/** Every chat as the sidebar lists it, and the projects they're filed under. */
export class ListChats extends Query.Service<ListChats>()("ai-chat/ListChats", {
	success: ChatList,
	error: Unreachable,
	staleTime: "30 seconds",
	tags: [Reads, ChatsTag],
}) {
	static readonly layer = this.toLayer(Chats.useSync((chats) => () => chats.list))
}
