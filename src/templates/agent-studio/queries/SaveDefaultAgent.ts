import { Command } from "effect/ui"
import { Effect, Schema } from "effect"
import { AgentChoice } from "../../../domain/AgentDefault.ts"
import { WorkspaceRefused } from "../domain/Workspace.ts"
import { Workspaces } from "../services/Workspaces.ts"
import { GetSettings } from "./GetSettings.ts"

/** Sets where new workspaces start, yours or a repository's, or clears it (`choice: null`); then reads the settings again. */
export class SaveDefaultAgent extends Command.Service<SaveDefaultAgent>()("agent-studio/SaveDefaultAgent", {
	args: { scope: Schema.Literals(["person", "repo"]), repo: Schema.optional(Schema.String), choice: Schema.NullOr(AgentChoice) },
	success: Schema.Void,
	error: WorkspaceRefused,
	mode: "queue",
}) {
	static readonly layer = this.toLayer(Workspaces.useSync((ws) => (input) =>
		ws.saveDefaultAgent === undefined ? Effect.fail(new WorkspaceRefused({ reason: "This runner keeps no defaults." }))
			: ws.saveDefaultAgent(input).pipe(Effect.andThen(GetSettings.invalidate()), Effect.asVoid)))
}
