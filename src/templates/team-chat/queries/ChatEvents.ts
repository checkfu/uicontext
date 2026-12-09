import { Command } from "effect/ui"
import { Effect, Stream } from "effect"
import { MessagesTag, WorkflowsTag, WorkspaceTag } from "../domain/Chat.ts"
import { Chat } from "../services/Chat.ts"

/** What other people do while the reader looks, as it happens. */
export const chatEvents = Stream.unwrap(Effect.map(Effect.service(Chat), (chat) => chat.events))

/** Refetches what someone else changed: a conversation's messages and reactions, the sidebar's counts and faces, Unreads and Activity, and the workflows a trigger ran. */
export class Refetch extends Command.Service<Refetch>()("team-chat/Refetch", { mode: "switch", invalidates: () => [MessagesTag, WorkspaceTag, WorkflowsTag] }) {
	static readonly layer = this.toLayer(Chat.useSync(() => () => Effect.void))
}
