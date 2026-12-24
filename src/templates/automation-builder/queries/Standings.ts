import { Query } from "effect/ui"
import { Schema } from "effect"
import { StandingApproval, StandingRequest } from "../../../domain/StandingApproval.ts"
import { ApprovalsTag, ConnectionsTag, WorkflowNotFound, WorkflowsTag } from "../domain/Workflow.ts"
import { Workflows } from "../services/Workflows.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Reads } from "../../shared/Reload.ts"

/** The yeses you gave workflows to change things through your accounts, each in force or taken back. */
export class ListStandings extends Query.Service<ListStandings>()("automation-builder/ListStandings", {
	success: Schema.Array(StandingApproval),
	error: Unreachable,
	staleTime: "30 seconds",
	tags: [Reads, ConnectionsTag, WorkflowsTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => () => workflows.standings))
}

/** The yeses others' published versions ask of you, waiting and answered, newest first. */
export class ListYesRequests extends Query.Service<ListYesRequests>()("automation-builder/ListYesRequests", {
	success: Schema.Array(StandingRequest),
	error: Unreachable,
	staleTime: "30 seconds",
	tags: [Reads, ApprovalsTag, ConnectionsTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => () => workflows.yesRequests))
}

/** The live version's steps that stop for want of someone's yes, each with why. */
export class GetWaitingYes extends Query.Service<GetWaitingYes>()("automation-builder/GetWaitingYes", {
	args: { id: Schema.String },
	success: Schema.Array(Schema.Struct({ step: Schema.String, text: Schema.String })),
	error: Schema.Union([WorkflowNotFound, Unreachable]),
	staleTime: "30 seconds",
	tags: [Reads, WorkflowsTag, ConnectionsTag, ApprovalsTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => ({ id }) => workflows.waitingYes(id)))
}
