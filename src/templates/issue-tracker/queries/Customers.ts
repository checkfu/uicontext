import { Query } from "effect/ui"
import { Customers, CustomersTag } from "../domain/Customers.ts"
import { Issues } from "../services/Issues.ts"
import { Unreachable } from "../../shared/sample.ts"

/** The customers and their requests, for the customer pages and an issue's requests. */
export class ListCustomers extends Query.Service<ListCustomers>()("issue-tracker/ListCustomers", {
	success: Customers,
	error: Unreachable,
	staleTime: "30 seconds",
	tags: [CustomersTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => () => issues.customers))
}
