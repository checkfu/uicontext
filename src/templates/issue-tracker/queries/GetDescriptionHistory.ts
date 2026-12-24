import { Query } from "effect/ui"
import { Schema } from "effect"
import { DescriptionVersion, IssueNotFound, IssuesTag } from "../domain/Issue.ts"
import { Issues } from "../services/Issues.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Reads } from "../../shared/Reload.ts"

/** An issue's description as it was, newest first. */
export class GetDescriptionHistory extends Query.Service<GetDescriptionHistory>()("issue-tracker/GetDescriptionHistory", {
	args: { id: Schema.String },
	success: Schema.Array(DescriptionVersion),
	error: Schema.Union([IssueNotFound, Unreachable]),
	staleTime: "30 seconds",
	tags: [Reads, IssuesTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => ({ id }) => issues.descriptionHistory(id)))
}
