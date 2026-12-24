import { Query } from "effect/ui"
import { Schema } from "effect"
import { IssueDetail, IssueNotFound, IssuesTag } from "../domain/Issue.ts"
import { Issues } from "../services/Issues.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Reads } from "../../shared/Reload.ts"

/** One issue with its description, for the issue page. */
export class GetIssue extends Query.Service<GetIssue>()("issue-tracker/GetIssue", {
	args: { id: Schema.String },
	success: IssueDetail,
	error: Schema.Union([IssueNotFound, Unreachable]),
	staleTime: "30 seconds",
	tags: [Reads, IssuesTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => ({ id }) => issues.get(id)))
}
