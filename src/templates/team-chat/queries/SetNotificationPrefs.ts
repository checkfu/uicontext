import { Command } from "effect/ui"
import { MeTag, WorkspaceTag } from "../domain/Chat.ts"
import { NotificationPrefs } from "../domain/Notifications.ts"
import { Chat } from "../services/Chat.ts"

/** Saves the reader's keywords, quiet hours and tab count; the sidebar's counts follow. */
export class SetNotificationPrefs extends Command.Service<SetNotificationPrefs>()("team-chat/SetNotificationPrefs", {
	args: { prefs: NotificationPrefs },
	mode: "switch",
	invalidates: () => [MeTag, WorkspaceTag],
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => ({ prefs }) => chat.setPrefs(prefs)))
}
