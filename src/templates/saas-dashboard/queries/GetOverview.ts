import { Query } from "effect/ui"
import { CustomersTag, Overview, OverviewArgs } from "../domain/Dashboard.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Dashboard } from "../services/Dashboard.ts"
import { Reads } from "../../shared/Reload.ts"

/** Revenue by day for a period, the period before beside it, and the payments that failed. */
export class GetOverview extends Query.Service<GetOverview>()("dashboard/GetOverview", {
	args: OverviewArgs.fields,
	success: Overview,
	error: Unreachable,
	staleTime: "5 minutes",
	tags: [Reads, CustomersTag],
}) {
	static readonly layer = this.toLayer(Dashboard.useSync((dashboard) => ({ range }) => dashboard.overview(range)))
}
