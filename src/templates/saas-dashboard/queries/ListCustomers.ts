import { Query } from "effect/ui"
import { Schema } from "effect"
import { Customer, CustomersTag } from "../domain/Dashboard.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Dashboard } from "../services/Dashboard.ts"
import { Reads } from "../../shared/Reload.ts"

/** Every account. */
export class ListCustomers extends Query.Service<ListCustomers>()("dashboard/ListCustomers", {
	success: Schema.Array(Customer),
	error: Unreachable,
	staleTime: "5 minutes",
	tags: [Reads, CustomersTag],
}) {
	static readonly layer = this.toLayer(Dashboard.useSync((dashboard) => () => dashboard.customers))
}
