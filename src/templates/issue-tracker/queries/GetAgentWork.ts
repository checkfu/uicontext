import { Command, Component, Query } from "effect/ui"
import { Effect, Schema } from "effect"
import { DelegationSession } from "../../../Delegation.core.ts"
import { AgentWorkTag } from "../domain/Agent.ts"
import { IssueNotFound } from "../domain/Issue.ts"
import { Issues } from "../services/Issues.ts"

/** The agent's latest session on one issue, or null when it was never delegated. */
export class GetAgentWork extends Query.Service<GetAgentWork>()("issue-tracker/GetAgentWork", {
	args: { id: Schema.String },
	success: Schema.NullOr(DelegationSession),
	error: IssueNotFound,
	staleTime: "30 seconds",
	tags: [AgentWorkTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => ({ id }) => issues.agentWork(id)))
}

/** Reads the session again: while the agent works, a page asks every few seconds. */
export const RefreshAgentWork = Command.make("issue-tracker/RefreshAgentWork", { args: { id: Schema.String } }, ({ id }) =>
	Effect.as(GetAgentWork.invalidate({ id }), Component.noop))
