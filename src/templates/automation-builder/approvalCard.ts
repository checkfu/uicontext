import type { ApprovalProps } from "../../Approval.core.ts"
import type { Outcome } from "../../domain/Outcome.ts"
import type { ClientCall } from "./domain/Clients.ts"
import type { StandingRequest } from "../../domain/StandingApproval.ts"
import { appOf, type Connection, eventOf } from "./domain/Apps.ts"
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

export const yesChoices = [
	{ id: "decline", label: "Decline", answered: "Declined", dismiss: true },
	{ id: "approve-30", label: "Yes for 30 days", answered: "Said yes for 30 days" },
	{ id: "approve", label: "Say yes", answered: "Said yes", primary: true },
] as const

/**
 * A published version asking for your yes as the kit's Approval card: which workflow, the step's
 * action and your account, whose runs make the calls. Saying yes lets the step run without asking
 * until the steps change; declining leaves it stopped.
 */
export const yesRequestProps = (options: {
	readonly request: StandingRequest
	readonly connections: ReadonlyArray<Connection>
	/** workflow titles by id */
	readonly titles: ReadonlyMap<string, string>
	/** member names by id */
	readonly names: ReadonlyMap<string, string>
	readonly outcome: Outcome | null
	readonly href: string
	readonly timeZone?: string
}): ApprovalProps => {
	const { request } = options
	const account = options.connections.find((c) => c.id === request.connection)
	const app = account === undefined ? undefined : appOf(account.app)
	const tool = account === undefined ? request.tool : (eventOf(account.app, request.tool)?.label ?? request.tool)
	const title = options.titles.get(request.automation) ?? request.automation
	const name = (id: string) => options.names.get(id) ?? id
	return {
		id: request.id,
		title: `${tool} with ${account?.label ?? "your account"}, each run, without asking`,
		fields: [
			{ label: "Account", value: `${app?.name ?? "App"} · ${account?.label ?? request.connection}` },
			{ label: "Runs as", value: name(request.grantee) },
			{ label: "Asked by", value: `${name(request.askedBy)}, publishing a new version` },
		],
		digest: request.key,
		tool: `${account?.app ?? "app"}.${request.tool}`,
		actor: { id: request.automation, name: title, kind: "routine", href: options.href },
		choices: yesChoices,
		can: ["answer"],
		state: request.state,
		outcome: options.outcome,
		...(options.timeZone === undefined ? {} : { timeZone: options.timeZone }),
	}
}
