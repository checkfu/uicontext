import { Query } from "effect/ui"
import { Schema } from "effect"
import { Tools, ToolsTag } from "../domain/Chat.ts"
import { Chat } from "../services/Chat.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Reads } from "../../shared/Reload.ts"

/** A channel's canvas and list. */
export class GetTools extends Query.Service<GetTools>()("team-chat/GetTools", {
	args: { conversation: Schema.String },
	success: Tools,
	error: Unreachable,
	staleTime: "30 seconds",
	tags: [Reads, ToolsTag],
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => ({ conversation }) => chat.tools(conversation)))
}
