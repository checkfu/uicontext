import { Query } from "effect/ui"
import { Schema } from "effect"
import { Item } from "../../../domain/Record.ts"
import { IssuesTag } from "../domain/Issue.ts"
import { Issues } from "../services/Issues.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Reads } from "../../shared/Reload.ts"

/** Every issue in the workspace. Views filter, sort and group it on the client. */
export class ListIssues extends Query.Service<ListIssues>()("issue-tracker/ListIssues", {
	success: Schema.Array(Item),
	error: Unreachable,
	staleTime: "30 seconds",
	tags: [Reads, IssuesTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => () => issues.list))
}
