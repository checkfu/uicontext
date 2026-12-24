import { Query } from "effect/ui"
import { Schema } from "effect"
import { Notice, NoticesTag } from "../domain/Dashboard.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Dashboard } from "../services/Dashboard.ts"
import { Reads } from "../../shared/Reload.ts"

/** What happened that the team should know, newest first. */
export class ListNotices extends Query.Service<ListNotices>()("dashboard/ListNotices", {
	success: Schema.Array(Notice),
	error: Unreachable,
	staleTime: "5 minutes",
	tags: [Reads, NoticesTag],
}) {
	static readonly layer = this.toLayer(Dashboard.useSync((dashboard) => () => dashboard.notices))
}
