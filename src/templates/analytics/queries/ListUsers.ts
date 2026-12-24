import { Query } from "effect/ui"
import { ReportsTag, UsersArgs, UsersPage } from "../domain/Analytics.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Analytics } from "../services/Analytics.ts"
import { Reads } from "../../shared/Reload.ts"

/** A page of users, searched, filtered by the segment and sorted. */
export class ListUsers extends Query.Service<ListUsers>()("analytics/ListUsers", {
	args: UsersArgs.fields,
	success: UsersPage,
	error: Unreachable,
	staleTime: "5 minutes",
	tags: [Reads, ReportsTag],
}) {
	static readonly layer = this.toLayer(Analytics.useSync((analytics) => (args) => analytics.users(args)))
}
