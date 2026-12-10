import { Command } from "effect/ui"
import { Effect, Schema } from "effect"
import { AccessChange } from "../domain/Access.ts"
import { WorkspaceRefused } from "../domain/Workspace.ts"
import { Workspaces } from "../services/Workspaces.ts"
import { GetSettings } from "./GetSettings.ts"

/** Invites, changes a role, removes someone, or resends or revokes an invitation in a repository; then reads the settings again. */
export class ChangeAccess extends Command.Service<ChangeAccess>()("agent-studio/ChangeAccess", {
	args: { repo: Schema.String, change: AccessChange },
	success: Schema.Void,
	error: WorkspaceRefused,
	mode: "queue",
}) {
	static readonly layer = this.toLayer(Workspaces.useSync((ws) => (input) =>
		ws.changeAccess === undefined ? Effect.fail(new WorkspaceRefused({ reason: "This runner keeps no people." }))
			: ws.changeAccess(input).pipe(Effect.andThen(GetSettings.invalidate()), Effect.asVoid)))
}
