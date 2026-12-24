import { Query } from "effect/ui"
import { Effect } from "effect"
import { StudioSettings } from "../domain/Settings.ts"
import { Workspaces } from "../services/Workspaces.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Reads } from "../../shared/Reload.ts"

export const SettingsTag = Query.Tag("agent-studio/settings")

/** The studio's settings; empty when the runner keeps none (Settings then doesn't show). */
export class GetSettings extends Query.Service<GetSettings>()("agent-studio/GetSettings", {
	success: StudioSettings,
	error: Unreachable,
	staleTime: "1 minute",
	tags: [Reads, SettingsTag],
}) {
	static readonly layer = this.toLayer(Workspaces.useSync((ws) => () => ws.settings ?? Effect.succeed({ repos: [], prompts: [], connections: [] })))
}
