import { Query } from "effect/ui"
import { Schema } from "effect"
import { IssuesTag } from "../domain/Issue.ts"
import { SearchHit } from "../domain/Search.ts"
import { Issues } from "../services/Issues.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Reads } from "../../shared/Reload.ts"

/** Issues whose title, description or comments say what was typed in the command menu. */
export class SearchIssues extends Query.Service<SearchIssues>()("issue-tracker/SearchIssues", {
	args: { query: Schema.String },
	success: Schema.Array(SearchHit),
	error: Unreachable,
	staleTime: "30 seconds",
	tags: [Reads, IssuesTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => ({ query }) => issues.search(query)))
}
