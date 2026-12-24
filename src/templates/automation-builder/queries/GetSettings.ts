import { Query } from "effect/ui"
import { RunSettings, SettingsTag } from "../domain/Workflow.ts"
import { Workflows } from "../services/Workflows.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Reads } from "../../shared/Reload.ts"

/** How failed runs are handled: autoreplay, and who hears about them. */
export class GetSettings extends Query.Service<GetSettings>()("automation-builder/GetSettings", {
	success: RunSettings,
	error: Unreachable,
	staleTime: "30 seconds",
	tags: [Reads, SettingsTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => () => workflows.settings))
}
