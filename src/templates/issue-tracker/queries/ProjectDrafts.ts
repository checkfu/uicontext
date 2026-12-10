import { Query } from "effect/ui"
import { Schema } from "effect"
import { IssueDraftsTag } from "../domain/Issue.ts"
import { KeptProjectDraft } from "../domain/Workspace.ts"
import { Issues } from "../services/Issues.ts"
import { Unreachable } from "../../shared/sample.ts"

/** The new projects the person put aside, newest first: the Drafts page and the sidebar's count. */
export class ListProjectDrafts extends Query.Service<ListProjectDrafts>()("issue-tracker/ListProjectDrafts", {
	success: Schema.Array(KeptProjectDraft),
	error: Unreachable,
	staleTime: "30 seconds",
	tags: [IssueDraftsTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => () => issues.projectDrafts))
}
