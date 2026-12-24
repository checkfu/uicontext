import { Query } from "effect/ui"
import { Me, MeTag } from "../domain/Chat.ts"
import { Chat } from "../services/Chat.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Reads } from "../../shared/Reload.ts"

/** The reader: their status, whether they're away, and whether notifications are paused. */
export class GetMe extends Query.Service<GetMe>()("team-chat/GetMe", {
	success: Me,
	error: Unreachable,
	staleTime: "5 minutes",
	tags: [Reads, MeTag],
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => () => chat.me))
}
