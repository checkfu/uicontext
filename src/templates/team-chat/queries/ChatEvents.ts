import { Command } from "effect/ui"
import { Effect, Stream } from "effect"
import { MessagesTag, WorkspaceTag } from "../domain/Chat.ts"
import { Chat } from "../services/Chat.ts"

/** What other people do while the reader looks, as it happens. */
export const chatEvents = Stream.unwrap(Effect.map(Effect.service(Chat), (chat) => chat.events))

/** Refetches what someone else's message changed: its conversation, the sidebar's counts, Unreads and Activity. */
export class Refetch extends Command.Service<Refetch>()("team-chat/Refetch", { mode: "switch", invalidates: () => [MessagesTag, WorkspaceTag] }) {
	static readonly layer = this.toLayer(Chat.useSync(() => () => Effect.void))
}
