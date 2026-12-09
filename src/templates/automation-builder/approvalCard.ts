import type { ApprovalProps } from "../../Approval.core.ts"
import type { Outcome } from "../../domain/Outcome.ts"
import type { ClientCall } from "./domain/Clients.ts"
import { type ApprovalRequest, builder } from "./domain/Workflow.ts"

// One approval request as the kit's Approval card, for the browser's page and the phone's screen
// alike: what the run wants to do, the trigger's data, who asked, and Approve or Decline for the
// approver. Anyone else sees who can answer.

export const approvalChoices = [
	{ id: "decline", label: "Decline", answered: "Declined", dismiss: true },
	{ id: "approve", label: "Approve", answered: "Approved", primary: true },
] as const

/** The choice's id as the service's decision. */
export const decisionOf = (choice: string) => (choice === "approve" ? "approved" as const : "declined" as const)

export const approvalProps = (request: ApprovalRequest, outcome: Outcome | null, href: string, timeZone?: string): ApprovalProps => ({
	id: request.id,
	title: request.title,
	fields: request.fields,
	digest: `${request.run}:${request.step}`,
	actor: { id: request.workflow, name: request.workflowTitle, kind: "routine", href },
	choices: approvalChoices,
	can: request.approver.id === builder.id ? ["answer"] : [],
	whoMayAnswer: `Only ${request.approver.name} can answer this.`,
	state: request.state,
	outcome,
	...(timeZone === undefined ? {} : { timeZone }),
})

/** A client's waiting call as the kit's Approval card: who asks, the tool, and what it would change. */
export const clientCallProps = (call: ClientCall, outcome: Outcome | null, timeZone?: string): ApprovalProps => ({
	id: call.id,
	title: call.title,
	fields: call.fields,
	digest: `${call.grant}:${call.tool}`,
	tool: call.tool,
	actor: { id: call.grant, name: call.client, kind: "agent" },
	choices: approvalChoices,
	can: ["answer"],
	state: call.state,
	outcome,
	...(timeZone === undefined ? {} : { timeZone }),
})
