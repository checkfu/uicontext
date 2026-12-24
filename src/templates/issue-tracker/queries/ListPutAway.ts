import { Query } from "effect/ui"
import { IssuesTag } from "../domain/Issue.ts"
import { PutAway, WorkspaceTag } from "../domain/Workspace.ts"
import { Issues } from "../services/Issues.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Reads } from "../../shared/Reload.ts"

/** Archived and deleted issues, and projects in the trash: the Archive page's lists. */
export class ListPutAway extends Query.Service<ListPutAway>()("issue-tracker/ListPutAway", {
	success: PutAway,
	error: Unreachable,
	staleTime: "30 seconds",
	tags: [Reads, IssuesTag, WorkspaceTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => () => issues.putAway))
}
