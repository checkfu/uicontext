import { Query } from "effect/ui"
import { Schema } from "effect"
import { EventSummary, ReportArgs, ReportsTag } from "../domain/Analytics.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Analytics } from "../services/Analytics.ts"
import { Reads } from "../../shared/Reload.ts"

/** Every tracked event with its count in the period. */
export class ListEvents extends Query.Service<ListEvents>()("analytics/ListEvents", {
	args: ReportArgs.fields,
	success: Schema.Array(EventSummary),
	error: Unreachable,
	staleTime: "5 minutes",
	tags: [Reads, ReportsTag],
}) {
	static readonly layer = this.toLayer(Analytics.useSync((analytics) => (args) => analytics.events(args)))
}
