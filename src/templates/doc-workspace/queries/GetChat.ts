import { Query } from "effect/ui"
import { Schema } from "effect"
import { AskTurn, PastChat } from "../domain/Brain.ts"
import { ChatTag } from "../domain/Doc.ts"
import { Docs } from "../services/Docs.ts"
import { Reads } from "../../shared/Reload.ts"

/** The Ask conversation, oldest question first. */
export class GetChat extends Query.Service<GetChat>()("doc-workspace/GetChat", {
	success: Schema.Array(AskTurn),
	staleTime: "5 minutes",
	tags: [Reads, ChatTag],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => () => docs.chat))
}

/** The person's conversations, the newest first. */
export class GetChats extends Query.Service<GetChats>()("doc-workspace/GetChats", {
	success: Schema.Array(PastChat),
	staleTime: "5 minutes",
	tags: [Reads, ChatTag],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => () => docs.chats))
}
