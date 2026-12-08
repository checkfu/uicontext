import { Query } from "effect/ui"
import { Schema } from "effect"
import { ApprovalRequest, ApprovalsTag, RunsTag } from "../domain/Workflow.ts"
import { Workflows } from "../services/Workflows.ts"
import { Unreachable } from "../../shared/sample.ts"

/** What runs are waiting on people to approve, and what was answered, newest first. */
export class ListApprovals extends Query.Service<ListApprovals>()("automation-builder/ListApprovals", {
	args: {},
	success: Schema.Array(ApprovalRequest),
	error: Unreachable,
	staleTime: "30 seconds",
	tags: [ApprovalsTag, RunsTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => () => workflows.approvals))
}
