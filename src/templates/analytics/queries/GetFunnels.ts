import { Query } from "effect/ui"
import { Funnels, ReportArgs, ReportsTag } from "../domain/Analytics.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Analytics } from "../services/Analytics.ts"
import { Reads } from "../../shared/Reload.ts"

/** The signup funnel and weekly retention cohorts. */
export class GetFunnels extends Query.Service<GetFunnels>()("analytics/GetFunnels", {
	args: ReportArgs.fields,
	success: Funnels,
	error: Unreachable,
	staleTime: "5 minutes",
	tags: [Reads, ReportsTag],
}) {
	static readonly layer = this.toLayer(Analytics.useSync((analytics) => (args) => analytics.funnels(args)))
}
