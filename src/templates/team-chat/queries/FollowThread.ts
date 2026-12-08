import { Command } from "effect/ui"
import { Schema } from "effect"
import { ActivityTag, MessagesTag, WorkspaceTag } from "../domain/Chat.ts"
import { Chat } from "../services/Chat.ts"

/** Follows a thread, so its new replies show in Activity, or unfollows it. */
export class FollowThread extends Command.Service<FollowThread>()("team-chat/FollowThread", {
	args: { parent: Schema.String, on: Schema.Boolean },
	mode: "switch",
	invalidates: () => [MessagesTag, ActivityTag, WorkspaceTag],
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => (follow) => chat.followThread(follow)))
}
