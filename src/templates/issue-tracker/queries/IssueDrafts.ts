import { Query } from "effect/ui"
import { Schema } from "effect"
import { Draft } from "../../../domain/Drafts.ts"
import { IssueDraftsTag } from "../domain/Issue.ts"
import { Issues } from "../services/Issues.ts"
import { Unreachable } from "../../shared/sample.ts"

/** The new issues the person closed before creating, newest first: the Drafts page and the sidebar's count. */
export class ListIssueDrafts extends Query.Service<ListIssueDrafts>()("issue-tracker/ListIssueDrafts", {
	success: Schema.Array(Draft),
	error: Unreachable,
	staleTime: "30 seconds",
	tags: [IssueDraftsTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => () => issues.issueDrafts))
}
