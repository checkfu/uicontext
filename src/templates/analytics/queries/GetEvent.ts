import { Query } from "effect/ui"
import { Schema } from "effect"
import { AnalyticsNotFound, EventDetail, ReportArgs, ReportsTag } from "../domain/Analytics.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Analytics } from "../services/Analytics.ts"
import { Reads } from "../../shared/Reload.ts"

/** One event over the period: by day, by dimension, and its latest occurrences. */
export class GetEvent extends Query.Service<GetEvent>()("analytics/GetEvent", {
	args: { name: Schema.String, ...ReportArgs.fields },
	success: EventDetail,
	error: Schema.Union([AnalyticsNotFound, Unreachable]),
	staleTime: "5 minutes",
	tags: [Reads, ReportsTag],
}) {
	static readonly layer = this.toLayer(Analytics.useSync((analytics) => ({ name, range, segment }) => analytics.event(name, { range, segment })))
}
