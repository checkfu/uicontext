import { Query } from "effect/ui"
import { Schema } from "effect"
import { SavedView } from "../../../domain/Record.ts"
import { ViewsTag } from "../domain/Issue.ts"
import { Issues } from "../services/Issues.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Reads } from "../../shared/Reload.ts"

/** The workspace's saved views, in sidebar order. */
export class ListViews extends Query.Service<ListViews>()("issue-tracker/ListViews", {
	success: Schema.Array(SavedView),
	error: Unreachable,
	staleTime: "30 seconds",
	tags: [Reads, ViewsTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => () => issues.views))
}

/** The projects list's saved views. */
export class ListProjectViews extends Query.Service<ListProjectViews>()("issue-tracker/ListProjectViews", {
	success: Schema.Array(SavedView),
	error: Unreachable,
	staleTime: "30 seconds",
	tags: [Reads, ViewsTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => () => issues.projectViews))
}
