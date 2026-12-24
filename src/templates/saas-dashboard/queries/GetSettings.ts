import { Query } from "effect/ui"
import { Settings, SettingsTag } from "../domain/Dashboard.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Dashboard } from "../services/Dashboard.ts"
import { Reads } from "../../shared/Reload.ts"

/** Your profile, what you're notified about, and the team. */
export class GetSettings extends Query.Service<GetSettings>()("dashboard/GetSettings", {
	success: Settings,
	error: Unreachable,
	staleTime: "5 minutes",
	tags: [Reads, SettingsTag],
}) {
	static readonly layer = this.toLayer(Dashboard.useSync((dashboard) => () => dashboard.settings))
}
