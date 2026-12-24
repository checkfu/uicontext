import { Query } from "effect/ui"
import { SettingsTag, Workspace } from "../domain/Analytics.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Analytics } from "../services/Analytics.ts"
import { Reads } from "../../shared/Reload.ts"

/** The workspace's team, API keys and billing. */
export class GetWorkspace extends Query.Service<GetWorkspace>()("analytics/GetWorkspace", {
	success: Workspace,
	error: Unreachable,
	staleTime: "5 minutes",
	tags: [Reads, SettingsTag],
}) {
	static readonly layer = this.toLayer(Analytics.useSync((analytics) => () => analytics.workspace))
}
