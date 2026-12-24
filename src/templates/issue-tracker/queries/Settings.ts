import { Query } from "effect/ui"
import { SettingsTag, WorkspaceSettings } from "../domain/Settings.ts"
import { Issues } from "../services/Issues.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Reads } from "../../shared/Reload.ts"

/** Members, invitations, API keys and notification choices, for Settings on both hosts. */
export class GetSettings extends Query.Service<GetSettings>()("issue-tracker/GetSettings", {
	success: WorkspaceSettings,
	error: Unreachable,
	staleTime: "30 seconds",
	tags: [Reads, SettingsTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => () => issues.settings))
}
