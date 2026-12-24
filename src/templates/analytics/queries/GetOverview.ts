import { Query } from "effect/ui"
import { Overview, ReportArgs, ReportsTag } from "../domain/Analytics.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Analytics } from "../services/Analytics.ts"
import { Reads } from "../../shared/Reload.ts"

/** The overview's numbers for a period and segment, beside the period before. */
export class GetOverview extends Query.Service<GetOverview>()("analytics/GetOverview", {
	args: ReportArgs.fields,
	success: Overview,
	error: Unreachable,
	staleTime: "5 minutes",
	tags: [Reads, ReportsTag],
}) {
	static readonly layer = this.toLayer(Analytics.useSync((analytics) => (args) => analytics.overview(args)))
}
