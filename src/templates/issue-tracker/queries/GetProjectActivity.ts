import { Query } from "effect/ui"
import { Schema } from "effect"
import { ActivityEntry } from "../../../domain/Activity.ts"
import { IssueRefused, IssuesTag } from "../domain/Issue.ts"
import { WorkspaceTag } from "../domain/Workspace.ts"
import { Issues } from "../services/Issues.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Reads } from "../../shared/Reload.ts"

/** What happened to a project, oldest first. */
export class GetProjectActivity extends Query.Service<GetProjectActivity>()("issue-tracker/GetProjectActivity", {
	args: { id: Schema.String },
	success: Schema.Array(ActivityEntry),
	error: Schema.Union([IssueRefused, Unreachable]),
	staleTime: "30 seconds",
	tags: [Reads, WorkspaceTag, IssuesTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => ({ id }) => issues.projectActivity(id)))
}
