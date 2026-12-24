import { Command, Query } from "effect/ui"
import { ChatRefused } from "../domain/Chat.ts"
import { AdminChange, SettingsTag, WorkspaceAdmin } from "../domain/Settings.ts"
import { Chat } from "../services/Chat.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Reads } from "../../shared/Reload.ts"

/** Who's here and who's invited, the teams, and how the workspace looks. */
export class GetSettings extends Query.Service<GetSettings>()("team-chat/GetSettings", {
	success: WorkspaceAdmin,
	error: Unreachable,
	staleTime: "5 minutes",
	tags: [Reads, SettingsTag],
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => () => chat.settings))
}

/** A change to the settings; a refusal says why. */
export class ChangeSettings extends Command.Service<ChangeSettings>()("team-chat/ChangeSettings", {
	args: { change: AdminChange },
	error: ChatRefused,
	invalidates: () => [SettingsTag],
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => ({ change }) => chat.changeSettings(change)))
}
