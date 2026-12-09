import { Query } from "effect/ui"
import { Schema } from "effect"
import { StandingApproval } from "../../../domain/StandingApproval.ts"
import { ConnectionsTag, WorkflowsTag } from "../domain/Workflow.ts"
import { Workflows } from "../services/Workflows.ts"
import { Unreachable } from "../../shared/sample.ts"

/** The yeses you gave workflows to change things through your accounts, each in force or taken back. */
export class ListStandings extends Query.Service<ListStandings>()("automation-builder/ListStandings", {
	success: Schema.Array(StandingApproval),
	error: Unreachable,
	staleTime: "30 seconds",
	tags: [ConnectionsTag, WorkflowsTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => () => workflows.standings))
}
