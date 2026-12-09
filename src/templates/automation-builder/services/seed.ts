import type { ClientCall } from "../domain/Clients.ts"
import type { ClientGrant } from "../../../domain/ClientGrant.ts"
import type { AuditEntry } from "../../../domain/Audit.ts"
import { defaultPolicy } from "../../../domain/RunPolicy.ts"
import type { ProposedChange } from "../../../domain/Proposal.ts"
import type { ConversationMessage } from "../../../Conversation.core.ts"
import type { Connection } from "../domain/Apps.ts"
import { assistant, builder, type Folder, type RunSettings, type Step, type Version, type Workflow, type WorkflowTemplate } from "../domain/Workflow.ts"

// The sample workspace the in-memory service starts from: ten workflows in four folders with their
// versions, the accounts they use, a fortnight of runs played from their steps (failures included,
// each with a cause a team would recognise), templates to start from, and what the assistant has
// proposed. Delete this file once your backend serves real workflows.

const step = (s: Partial<Step> & Pick<Step, "id" | "kind" | "app" | "event">): Step => ({
	account: null, title: null, fields: {}, disabled: false, test: null, sample: null, paths: [], ...s,
})
const rule = (left: string, op: string, right = "") => JSON.stringify({ match: "all", rules: [{ left, op, right }] })
const tested = (at: string) => ({ status: "succeeded" as const, at, input: {}, output: {}, stale: false })

export const seedFolders: ReadonlyArray<Folder> = [
	{ id: "sales", name: "Sales", owner: "tariq", everyone: "editor", shares: [] },
	// Dev's folder: the rest of the workspace can look, and Priya can change it
	{ id: "success", name: "Customer success", owner: "dev", everyone: "viewer", shares: [{ member: "priya", role: "editor" }] },
	{ id: "finance", name: "Finance", owner: "priya", everyone: "editor", shares: [] },
	{ id: "ops", name: "Operations", owner: "dev", everyone: "editor", shares: [] },
]

export const seedSettings: RunSettings = { autoreplay: true, notify: "each", chatAlerts: false }

export const seedConnections: ReadonlyArray<Connection> = [
	{ id: "crm-sales", app: "crm", label: "sales@northwind.example", status: "connected", owner: "jonah", shared: true },
	{ id: "chat-northwind", app: "chat", label: "Northwind workspace", status: "connected", owner: "priya", shared: true },
	{ id: "mail-tariq", app: "mail", label: "tariq@northwind.example", status: "expired", reason: "the sign-in expired on Nov 24.", owner: "tariq", shared: false },
	{ id: "mail-team", app: "mail", label: "team@northwind.example", status: "connected", owner: "tariq", shared: true },
	{ id: "billing-main", app: "billing", label: "Northwind billing", status: "connected", owner: "priya", shared: true },
	{ id: "api-orders", app: "api", label: "Orders API (api.northwind.example)", status: "connected", owner: "tariq", shared: true },
	{ id: "sheets-ops", app: "sheets", label: "ops@northwind.example", status: "connected", owner: "dev", shared: true },
	{ id: "tasks-ops", app: "tasks", label: "Northwind projects", status: "connected", owner: "tariq", shared: false },
	{ id: "helpdesk-support", app: "helpdesk", label: "support@northwind.example", status: "connected", owner: "jonah", shared: true },
	{ id: "calendar-tariq", app: "calendar", label: "tariq@northwind.example", status: "connected", owner: "tariq", shared: false },
	// Dev's own: nobody else sees it until he shares it
	{ id: "calendar-dev", app: "calendar", label: "dev@northwind.example", status: "connected", owner: "dev", shared: false },
]

const leadIntake: ReadonlyArray<Step> = [
	step({ id: "form", kind: "trigger", app: "forms", event: "new-response", fields: { form: "inquiries" }, sample: "resp-118", test: tested("2026-11-30T13:38:00Z") }),
	step({ id: "has-email", kind: "filter", app: "filter", event: "only-if", fields: { conditions: rule("{{form.email}}", "exists") } }),
	step({
		id: "size", kind: "paths", app: "paths", event: "split", title: "Split by company size",
		paths: [
			{
				id: "big", label: "Large company", conditions: rule("{{form.company_size}}", "gt", "200"),
				steps: [
					step({ id: "contact", kind: "action", app: "crm", event: "create-contact", account: "crm-sales", test: tested("2026-11-30T13:39:00Z"),
						fields: { email: "{{form.email}}", name: "{{form.name}}", company: "{{form.company}}", stage: "qualified", owner: "jonah" } }),
					step({ id: "notify", kind: "action", app: "chat", event: "send-channel", account: "chat-northwind",
						fields: { channel: "#sales", message: "New lead: {{form.name}} from {{form.company}} ({{form.company_size}} people). {{contact.url}}", notify: "true" } }),
				],
			},
			{
				id: "small", label: "Everyone else", conditions: rule("", ""),
				steps: [
					step({ id: "reply", kind: "action", app: "mail", event: "send-email", account: "mail-tariq",
						fields: { to: "{{form.email}}", subject: "Thanks for getting in touch, {{form.name}}", body: "Hi {{form.name}},\n\nThanks for your note. Here’s our pricing guide, and a link to book a call." } }),
				],
			},
		],
	}),
	step({ id: "log", kind: "action", app: "sheets", event: "add-row", disabled: true, fields: { values: "{{form.name}}\n{{form.company}}" } }),
]

const digest: ReadonlyArray<Step> = [
	step({ id: "weekly", kind: "trigger", app: "schedule", event: "weekly", fields: { day: "monday", time: "09:00", zone: "America/New_York" }, sample: "next", test: tested("2026-11-23T08:00:00Z") }),
	step({ id: "deal", kind: "search", app: "crm", event: "find-contact", account: "crm-sales", title: "Find the week’s top contact", fields: { email: "jonah@northwind.example" }, test: tested("2026-11-23T08:01:00Z") }),
	step({ id: "wait", kind: "delay", app: "delay", event: "for", fields: { amount: "5", unit: "minutes" }, test: tested("2026-11-23T08:01:30Z") }),
	step({ id: "post", kind: "action", app: "chat", event: "send-channel", account: "chat-northwind", test: tested("2026-11-23T08:02:00Z"),
		fields: { channel: "#sales", message: "Week {{weekly.week}}: {{deal.owner}} has the most new contacts. Nice work.", notify: "false" } }),
]

const churn: ReadonlyArray<Step> = [
	step({ id: "canceled", kind: "trigger", app: "billing", event: "subscription-canceled", account: "billing-main", sample: "sub-77", test: tested("2026-11-20T10:00:00Z") }),
	step({ id: "update", kind: "action", app: "crm", event: "update-contact", account: "crm-sales", fields: { email: "{{canceled.email}}", stage: "churned" }, test: tested("2026-11-20T10:01:00Z"),
		// when the CRM refuses, someone still hears about the cancellation
		paths: [{ id: "update-fails", label: "If it fails", conditions: "", steps: [
			step({ id: "tell-cs", kind: "action", app: "chat", event: "send-channel", account: "chat-northwind", test: tested("2026-11-20T10:01:30Z"),
				fields: { channel: "#customer-success", message: "{{canceled.email}} canceled, but the CRM refused the change: {{update.error}}", notify: "false" } }),
		] }] }),
	step({ id: "owner", kind: "action", app: "chat", event: "send-direct", account: "chat-northwind", fields: { person: "{{update.owner_email}}", message: "" } }),
]

const dealInvoice: ReadonlyArray<Step> = [
	step({ id: "won", kind: "trigger", app: "crm", event: "new-deal", account: "crm-sales", sample: "deal-91", test: tested("2026-11-12T10:00:00Z") }),
	step({ id: "is-won", kind: "filter", app: "filter", event: "only-if", test: tested("2026-11-12T10:00:30Z"),
		fields: { conditions: JSON.stringify({ match: "all", rules: [{ left: "{{won.stage}}", op: "equals", right: "Won" }, { left: "{{won.amount}}", op: "gt", right: "0" }] }) } }),
	step({ id: "approve", kind: "action", app: "approval", event: "ask", test: tested("2026-11-12T10:00:45Z"),
		fields: { approver: "tariq", request: "Invoice {{won.deal}} for ${{won.amount}}" } }),
	step({ id: "invoice", kind: "action", app: "billing", event: "create-invoice", account: "billing-main", test: tested("2026-11-12T10:01:00Z"),
		fields: { customer: "{{won.billing_email}}", amount: "{{won.amount}}" } }),
	step({ id: "tell", kind: "action", app: "chat", event: "send-channel", account: "chat-northwind", test: tested("2026-11-12T10:02:00Z"),
		fields: { channel: "#finance", message: "Invoice {{invoice.invoice}} drafted for {{won.deal}}: ${{won.amount}}.", notify: "false" } }),
]

// "Urgent" tickets, or any whose subject says something is down: two "or" groups
const urgentRule = JSON.stringify({
	match: "all",
	rules: [{ left: "{{ticket.priority}}", op: "equals", right: "Urgent" }],
	or: [[{ left: "{{ticket.subject}}", op: "contains", right: "down" }, { left: "{{ticket.priority}}", op: "not-equals", right: "Low" }]],
})
const urgentTickets: ReadonlyArray<Step> = [
	step({ id: "ticket", kind: "trigger", app: "helpdesk", event: "new-ticket", account: "helpdesk-support", sample: "t-40917", test: tested("2026-11-18T09:00:00Z") }),
	step({ id: "urgent", kind: "filter", app: "filter", event: "only-if", fields: { conditions: urgentRule }, test: tested("2026-11-18T09:00:20Z") }),
	step({ id: "escalate", kind: "action", app: "chat", event: "send-channel", account: "chat-northwind", test: tested("2026-11-18T09:01:00Z"),
		fields: { channel: "#support-escalations", message: "Urgent ticket from {{ticket.customer}}: {{ticket.subject}}\n{{ticket.url}}", notify: "true" } }),
	step({ id: "follow-up", kind: "action", app: "tasks", event: "create-task", account: "tasks-ops", test: tested("2026-11-18T09:02:00Z"),
		fields: { title: "Follow up with {{ticket.customer}}: {{ticket.subject}}", assignee: "Dev Patel", due: "" } }),
	step({ id: "page", kind: "action", app: "subflow", event: "call", test: tested("2026-11-18T09:02:30Z"),
		fields: { workflow: "on-call", input: "Urgent ticket from {{ticket.customer}}: {{ticket.subject}}" } }),
]

// called by other workflows: one place to say how the on-call person hears about trouble
const onCall: ReadonlyArray<Step> = [
	step({ id: "call", kind: "trigger", app: "subflow", event: "called", sample: "call-1", test: tested("2026-11-18T09:03:00Z") }),
	step({ id: "dm", kind: "action", app: "chat", event: "send-direct", account: "chat-northwind", test: tested("2026-11-18T09:03:20Z"),
		fields: { person: "dev@northwind.example", message: "You’re on call: {{call.input}} (from {{call.caller}})" } }),
]

const eventSignups: ReadonlyArray<Step> = [
	step({ id: "signup", kind: "trigger", app: "forms", event: "new-response", fields: { form: "event" }, sample: "resp-116", test: tested("2026-11-10T12:00:00Z") }),
	step({ id: "row", kind: "action", app: "sheets", event: "add-row", account: "sheets-ops", test: tested("2026-11-10T12:01:00Z"),
		fields: { sheet: "events", values: "{{signup.name}}\n{{signup.email}}\n{{signup.company}}" } }),
	step({ id: "confirm", kind: "action", app: "mail", event: "send-email", account: "mail-team", test: tested("2026-11-10T12:02:00Z"),
		fields: { to: "{{signup.email}}", subject: "You’re on the list, {{signup.name}}", body: "Hi {{signup.name}},\n\nThanks for signing up. We’ll send the address and agenda a week before." } }),
]

const failedPayment: ReadonlyArray<Step> = [
	step({ id: "declined", kind: "trigger", app: "billing", event: "payment-failed", account: "billing-main", sample: "pay-3310", test: tested("2026-11-05T15:00:00Z") }),
	step({ id: "grace", kind: "delay", app: "delay", event: "for", fields: { amount: "2", unit: "hours" }, test: tested("2026-11-05T15:00:30Z") }),
	step({ id: "email", kind: "action", app: "mail", event: "send-email", account: "mail-team", test: tested("2026-11-05T15:01:00Z"),
		fields: { to: "{{declined.email}}", subject: "Your payment to Northwind didn’t go through", body: "Hi,\n\nYour payment of ${{declined.amount}} was declined ({{declined.decline}}). Update your card to keep your account active." } }),
	step({ id: "flag", kind: "action", app: "crm", event: "update-contact", account: "crm-sales", fields: { email: "{{declined.email}}", stage: "at-risk" }, test: tested("2026-11-05T15:02:00Z") }),
]

// version 2 says when the card is tried again; it uses Tariq's team mail, so it waits for his yes
const failedPaymentRetry: ReadonlyArray<Step> = failedPayment.map((s) => (s.id === "email" ? { ...s, fields: { ...s.fields, body: `${s.fields.body ?? ""} We’ll try it again in 3 days.` } } : s))

const newHire: ReadonlyArray<Step> = [
	step({ id: "hire", kind: "trigger", app: "forms", event: "new-response", fields: { form: "onboarding" }, sample: "resp-116", test: tested("2026-11-02T09:00:00Z") }),
	step({ id: "laptop", kind: "action", app: "tasks", event: "create-task", account: "tasks-ops", test: tested("2026-11-02T09:01:00Z"),
		fields: { title: "Set up a laptop for {{hire.name}}", assignee: "Dev Patel", due: "" } }),
	step({ id: "welcome", kind: "action", app: "calendar", event: "create-event", account: "calendar-tariq", test: tested("2026-11-02T09:02:00Z"),
		fields: { title: "Welcome call with {{hire.name}}", start: "2026-12-07 10:00", guests: "{{hire.email}}" } }),
	step({ id: "hello", kind: "action", app: "chat", event: "send-direct", account: "chat-northwind", test: tested("2026-11-02T09:03:00Z"),
		fields: { person: "{{hire.email}}", message: "Welcome to Northwind, {{hire.name}}! Your welcome call is on your calendar." } }),
]

const meetingPrep: ReadonlyArray<Step> = [
	step({ id: "soon", kind: "trigger", app: "calendar", event: "event-starting", account: "calendar-tariq", sample: "ev-221", test: tested("2026-10-30T10:00:00Z") }),
	step({ id: "who", kind: "search", app: "crm", event: "find-contact", account: "crm-sales", fields: { email: "{{soon.guest}}" }, test: tested("2026-10-30T10:01:00Z") }),
	step({ id: "brief", kind: "action", app: "mail", event: "send-email", account: "mail-tariq", test: tested("2026-10-30T10:02:00Z"),
		fields: { to: "tariq@northwind.example", subject: "Prep: {{soon.title}}", body: "Starts {{soon.start}}. Contact {{who.id}}, owned by {{who.owner}}." } }),
]

const supportSummary: ReadonlyArray<Step> = [
	step({ id: "morning", kind: "trigger", app: "schedule", event: "daily", fields: { time: "08:30" }, sample: "next", test: tested("2026-11-14T08:30:00Z") }),
	step({ id: "open", kind: "search", app: "helpdesk", event: "count-open", account: "helpdesk-support", fields: { view: "all" }, test: tested("2026-11-14T08:31:00Z") }),
	step({ id: "post", kind: "action", app: "chat", event: "send-channel", account: "chat-northwind", test: tested("2026-11-14T08:32:00Z"),
		fields: { channel: "#customer-success", message: "Good morning. {{open.count}} tickets are open; the oldest has waited {{open.oldest}}.", notify: "false" } }),
]

/** The summary since version 2: an agent reads the queue and keeps notes from morning to morning. */
const supportSummaryAgent: ReadonlyArray<Step> = [
	supportSummary[0]!,
	supportSummary[1]!,
	step({ id: "triage", kind: "action", app: "ai", event: "agent", title: "Read the queue", test: tested("2026-11-21T08:31:30Z"),
		fields: { knowledge: "all", task: "Read the {{open.count}} open tickets. Say in two lines what changed since yesterday and what needs a person.", remember: "true" } }),
	step({ id: "post", kind: "action", app: "chat", event: "send-channel", account: "chat-northwind", test: tested("2026-11-21T08:32:00Z"),
		fields: { channel: "#customer-success", message: "Good morning. {{open.count}} tickets are open; the oldest has waited {{open.oldest}}.\n{{triage.answer}}", notify: "false" } }),
]

/** The builder's knowledge files, which AI steps answer from. */
export const seedKnowledge: ReadonlyArray<{ readonly id: string; readonly name: string; readonly size: number; readonly added: string; readonly reads: number }> = [
	{ id: "kf-1", name: "Support playbook 2026.pdf", size: 1_840_000, added: "2026-11-20T15:12:00Z", reads: 9 },
	{ id: "kf-2", name: "Refund policy.docx", size: 96_000, added: "2026-11-20T15:13:00Z", reads: 4 },
	{ id: "kf-3", name: "Plan limits by tier.xlsx", size: 41_000, added: "2026-11-27T10:02:00Z", reads: 0 },
]

/** Grants for outside AI clients, newest first: one standing for edits, one for everything, one ended. */
export const seedGrants: ReadonlyArray<ClientGrant> = [
	{ id: "grant-3", client: "Support agent", level: 3, reach: ["Escalate urgent tickets", "Daily support summary"], issuedAt: "2026-11-29T09:00:00Z", expiresAt: "2026-12-06T09:00:00Z", lastUsedAt: "2026-11-30T13:20:00Z", calls: 41 },
	{ id: "grant-2", client: "Editor on Tariq’s laptop", level: 2, reach: [], issuedAt: "2026-11-24T16:30:00Z", expiresAt: "2026-12-24T16:30:00Z", lastUsedAt: "2026-11-30T11:02:00Z", calls: 212 },
	{ id: "grant-1", client: "Quarter-end script", level: 1, reach: ["Invoice won deals"], issuedAt: "2026-09-30T08:00:00Z", expiresAt: "2026-10-31T08:00:00Z", lastUsedAt: "2026-10-31T07:58:00Z", calls: 1_904 },
]

/** Calls from clients that can't be put back, waiting for Tariq's yes. */
export const seedClientCalls: ReadonlyArray<ClientCall> = [
	{
		id: "call-2", grant: "grant-3", client: "Support agent", tool: "set_workflow_on", workflow: "urgent-tickets", title: "Turn off Escalate urgent tickets",
		fields: [{ label: "Why", value: "It posted the same outage to #support-escalations 14 times in an hour." }, { label: "Workflow", value: "Escalate urgent tickets" }],
		at: "2026-11-30T13:20:00Z", state: { _tag: "Pending" },
	},
	{
		id: "call-1", grant: "grant-3", client: "Support agent", tool: "publish_workflow", workflow: "support-summary", title: "Publish version 3 of Daily support summary",
		fields: [{ label: "Changes", value: "Counts tickets tagged spam apart, and leaves them out of the open total." }, { label: "Workflow", value: "Daily support summary" }],
		at: "2026-11-30T12:58:00Z", state: { _tag: "Pending" },
	},
]

/** What AI clients did for Tariq, call by call, newest first: tool, what it touched, how it ended, how long it took. */
export const seedClientActivity: ReadonlyArray<AuditEntry> = ([
	["2026-11-30T13:20:00Z", "grant-3", "Asked to turn off a workflow", "edit", "Escalate urgent tickets", "waiting", 38, "Waits for your yes"],
	["2026-11-30T13:18:40Z", "grant-3", "Read runs", "read", "Escalate urgent tickets", "succeeded", 112, undefined],
	["2026-11-30T12:58:00Z", "grant-3", "Asked to publish a draft", "publish", "Daily support summary", "waiting", 41, "Waits for your yes"],
	["2026-11-30T12:57:12Z", "grant-3", "Saved a draft", "edit", "Daily support summary", "succeeded", 230, undefined],
	["2026-11-30T12:55:03Z", "grant-3", "Read a workflow", "read", "Daily support summary", "succeeded", 64, undefined],
	["2026-11-30T12:40:21Z", "grant-3", "Ran a workflow", "run", "Invoice won deals", "refused", 9, "Outside the grant’s reach"],
	["2026-11-30T11:02:00Z", "grant-2", "Saved a draft", "edit", "New lead intake", "succeeded", 188, undefined],
	["2026-11-30T11:01:31Z", "grant-2", "Searched apps and fields", "read", "Pipeline CRM", "succeeded", 95, undefined],
	["2026-11-30T10:47:09Z", "grant-2", "Ran a workflow", "run", "Weekly pipeline digest", "failed", 4_210, "The chat account needs signing in again"],
	["2026-11-30T10:46:55Z", "grant-2", "Listed workflows", "read", "Workspace", "succeeded", 51, undefined],
	["2026-11-29T16:12:44Z", "grant-2", "Published a draft", "publish", "Weekly pipeline digest", "refused", 12, "Publishing needs the Everything level"],
	["2026-10-31T07:58:00Z", "grant-1", "Read runs", "read", "Invoice won deals", "succeeded", 140, undefined],
] as const).map(([at, grant, action, kind, target, status, ms, reason], i) => {
	const client = seedGrants.find((g) => g.id === grant)!.client
	return {
		id: `client-call-${i}`, at, actor: { id: grant, name: client, kind: "agent" }, onBehalfOf: builder, via: "MCP", action, kind,
		target: { label: target }, result: { status, ...(reason === undefined ? {} : { reason }) }, detail: ms >= 1000 ? `${(ms / 1000).toFixed(1)} s` : `${ms} ms`,
	}
})

/** What agent steps remember, per workflow: notes they saved with "Remember across runs" on. */
export const seedNotes: ReadonlyArray<{ readonly id: string; readonly workflow: string; readonly step: string; readonly test?: boolean; readonly note: string; readonly at: string }> = [
	{ id: "note-1", workflow: "support-summary", step: "triage", note: "Halcyon Health’s tickets go to Ana first; she owns the account.", at: "2026-11-30T08:31:40Z" },
	{ id: "note-2", workflow: "support-summary", step: "triage", note: "Refund questions over $500 wait on finance; say so rather than promising a date.", at: "2026-11-29T08:31:35Z" },
	{ id: "note-3", workflow: "support-summary", step: "triage", note: "The login outage on Nov 26 is fixed. Tickets about it can be closed with the status page link.", at: "2026-11-27T08:31:50Z" },
	{ id: "note-4", workflow: "support-summary", step: "triage", test: true, note: "Count tickets tagged spam apart; don’t include them in the open total.", at: "2026-11-21T08:31:30Z" },
]

const base = { alerts: true, changed: false, policy: { ...defaultPolicy, watch: false }, paused: null, addressVersion: 1 } as const
const watched = { ...defaultPolicy, watch: true }
export const seedWorkflows: ReadonlyArray<Workflow> = [
	{ ...base, id: "lead-intake", title: "New lead intake", description: "Route website inquiries: big companies to sales, everyone else gets a reply.", status: "draft", live: null, changed: true, folder: "sales", owner: "Tariq Hassan", steps: leadIntake },
	{ ...base, id: "pipeline-digest", title: "Weekly pipeline digest", description: "Post the week’s top contact owner to #sales every Monday.", status: "on", live: 3, folder: "sales", owner: "Jonah Okafor", steps: digest },
	{ ...base, id: "meeting-prep", title: "Meeting prep email", description: "An hour before a call with a customer, email their CRM details.", status: "off", live: 2, folder: "sales", owner: "Tariq Hassan", steps: meetingPrep },
	{ ...base, id: "deal-invoice", title: "Invoice won deals", description: "Draft an invoice when a deal is won, and tell #finance.", status: "on", live: 2, folder: "finance", owner: "Priya Sethi", steps: dealInvoice, policy: watched },
	{ ...base, id: "failed-payment", title: "Failed payment follow-up", description: "Two hours after a card is declined, email the customer and flag the account.", status: "on", live: 2, folder: "finance", owner: "Priya Sethi", steps: failedPaymentRetry },
	{ ...base, id: "urgent-tickets", title: "Escalate urgent tickets", description: "Post urgent tickets and outages in #support-escalations and open a follow-up task.", status: "on", live: 4, folder: "success", owner: "Dev Patel", steps: urgentTickets },
	{ ...base, id: "on-call", title: "Page the on-call", description: "Other workflows call it to message whoever is on call.", status: "on", live: 1, folder: "success", owner: "Dev Patel", steps: onCall },
	{ ...base, id: "support-summary", title: "Daily support summary", description: "Each morning, post how many tickets are open and the oldest wait.", status: "on", live: 2, folder: "success", owner: "Dev Patel", steps: supportSummaryAgent },
	{ ...base, id: "churn-alert", title: "Churn alert", description: "Tell the account owner when a customer cancels.", status: "off", live: 1, changed: true, alerts: false, folder: "success", owner: "Priya Sethi", steps: churn },
	{ ...base, id: "event-signups", title: "Event sign-ups to a sheet", description: "Add each event sign-up to the guest sheet and send a confirmation.", status: "on", live: 2, folder: "ops", owner: "Dev Patel", steps: eventSignups, policy: watched },
	{ ...base, id: "new-hire", title: "New hire onboarding", description: "Open the laptop task, book the welcome call and say hello.", status: "on", live: 1, folder: "ops", owner: "Tariq Hassan", steps: newHire },
]

export const seedVersions: Readonly<Record<string, ReadonlyArray<Version>>> = {
	"pipeline-digest": [
		{ number: 3, at: "2026-11-16T15:20:00Z", by: "Tariq Hassan", note: "Wait five minutes so the CRM finishes its nightly sync.", steps: digest },
		{ number: 2, at: "2026-11-02T11:05:00Z", by: "Jonah Okafor", note: "Name the top owner in the message.", steps: digest.filter((s) => s.id !== "wait") },
		{ number: 1, at: "2026-10-26T09:40:00Z", by: "Tariq Hassan", note: "", steps: [digest[0]!, digest[3]!] },
	],
	"churn-alert": [{ number: 1, at: "2026-11-20T10:30:00Z", by: "Priya Sethi", note: "First version.", steps: churn.slice(0, 2) }],
	"meeting-prep": [
		{ number: 2, at: "2026-10-30T10:10:00Z", by: "Tariq Hassan", note: "Add who owns the contact.", steps: meetingPrep },
		{ number: 1, at: "2026-10-21T16:00:00Z", by: "Tariq Hassan", note: "", steps: meetingPrep },
	],
	"deal-invoice": [
		{ number: 2, at: "2026-11-12T10:05:00Z", by: "Priya Sethi", note: "Only won deals with an amount.", steps: dealInvoice },
		{ number: 1, at: "2026-11-03T14:00:00Z", by: "Priya Sethi", note: "", steps: dealInvoice.filter((s) => s.id !== "is-won") },
	],
	"failed-payment": [
		{ number: 2, at: "2026-11-30T09:10:00Z", by: "Priya Sethi", note: "Say when the card is tried again.", steps: failedPaymentRetry },
		{ number: 1, at: "2026-11-05T15:10:00Z", by: "Priya Sethi", note: "First version.", steps: failedPayment },
	],
	"urgent-tickets": [
		{ number: 4, at: "2026-11-18T09:05:00Z", by: "Dev Patel", note: "Also catch tickets that say something is down.", steps: urgentTickets },
		{ number: 3, at: "2026-11-11T13:00:00Z", by: "Dev Patel", note: "Open a follow-up task.", steps: urgentTickets },
		{ number: 2, at: "2026-11-04T10:00:00Z", by: "Dev Patel", note: "Post in #support-escalations, not #support.", steps: urgentTickets.slice(0, 3) },
		{ number: 1, at: "2026-10-28T09:00:00Z", by: "Dev Patel", note: "", steps: urgentTickets.slice(0, 3) },
	],
	"support-summary": [
		{ number: 2, at: "2026-11-21T08:40:00Z", by: "Dev Patel", note: "An agent reads the queue and remembers across runs.", steps: supportSummaryAgent },
		{ number: 1, at: "2026-11-14T08:40:00Z", by: "Dev Patel", note: "First version.", steps: supportSummary },
	],
	"event-signups": [
		{ number: 2, at: "2026-11-10T12:10:00Z", by: "Dev Patel", note: "Send a confirmation email.", steps: eventSignups },
		{ number: 1, at: "2026-11-03T11:00:00Z", by: "Dev Patel", note: "", steps: eventSignups.slice(0, 2) },
	],
	"new-hire": [{ number: 1, at: "2026-11-02T09:10:00Z", by: "Tariq Hassan", note: "First version.", steps: newHire }],
}

/** A failure a seed run meets at one step: what the app said, why, and whether it passes on its own. */
export interface SeedFailure {
	readonly step: string
	readonly reason: string
	readonly why: string
	readonly fix?: string
	/** a time-out or a rate limit: replaying later usually works, so autoreplay tries it */
	readonly passing?: boolean
	/** it keeps failing, replays and tests included, while the step's field still holds this value */
	readonly while?: { readonly field: string; readonly value: string }
	/** what the assistant says when it looks at the failure */
	readonly look?: string
	/** the change to the step's field that fixes it; `was` is the old value as people read it */
	readonly remedy?: { readonly field: string; readonly value: string; readonly was: string }
}
export interface SeedRun {
	readonly workflow: string
	readonly at: string
	readonly trigger: string
	readonly test: boolean
	/** the trigger's record for this run */
	readonly sample?: string
	readonly fail?: SeedFailure
	/** its approval step still waits for an answer; other seeded runs approve at once */
	readonly waits?: boolean
	/** autoreplay ran it again 5 minutes later, and how that went */
	readonly autoreplay?: "succeeded" | "failed"
}

const timeout: SeedFailure = {
	step: "escalate", passing: true,
	reason: "Team Chat didn’t answer within 30 seconds.",
	why: "Team Chat was down from 02:10 to 02:40 UTC. Runs in that window time out; a replay after it works.",
	look: "Team Chat was down for half an hour, so the message timed out. Nothing in the workflow needs to change; a replay works now.",
}
const renamedSheet: SeedFailure = {
	step: "row", fix: "Open the step",
	while: { field: "sheet", value: "events" },
	reason: "Sheets couldn’t find the sheet “Event sign-ups”.",
	why: "Sheets finds a sheet by its name, and someone renamed it “Event sign-ups (archive)” on Nov 29. Choose the sheet again in this step, then replay the failed runs.",
	look: "The sheet was renamed on Nov 29, and the step still asks for it by its old name. Every sign-up since has failed here.",
	remedy: { field: "sheet", value: "events-archive", was: "Event sign-ups" },
}
const rateLimit: SeedFailure = {
	step: "flag", passing: true,
	reason: "Pipeline CRM answered 429: too many requests.",
	why: "Pipeline CRM allows 100 requests a minute for the whole workspace, and its nightly contact import was using them all. Replay after 04:00, when the import ends.",
	look: "The CRM’s nightly import used up the workspace’s requests. Nothing in the workflow needs to change; a replay after 04:00 works.",
}
const noEmail: SeedFailure = {
	step: "invoice",
	reason: "Billing refused the invoice: the customer email is empty.",
	why: "This deal came from the spreadsheet import, which leaves Billing email blank. Add the email to the deal in Pipeline CRM, then replay from this step.",
	look: "The deal came from the spreadsheet import, which leaves the billing email blank. Add the email to the deal in Pipeline CRM, then replay from this step.",
}

/** Runs the sample service plays from the steps above when it starts, newest first. */
export const seedRuns: ReadonlyArray<SeedRun> = [
	{ workflow: "lead-intake", at: "2026-11-30T13:42:00Z", trigger: "Test", test: true, sample: "resp-117" },
	{ workflow: "lead-intake", at: "2026-11-30T13:40:00Z", trigger: "Test", test: true, sample: "resp-118" },
	{ workflow: "urgent-tickets", at: "2026-11-30T13:10:00Z", trigger: "New ticket", test: false },
	{ workflow: "event-signups", at: "2026-11-30T12:55:00Z", trigger: "New form response", test: false, fail: renamedSheet },
	{ workflow: "deal-invoice", at: "2026-11-30T12:40:00Z", trigger: "New deal", test: false, sample: "deal-92", waits: true },
	{ workflow: "deal-invoice", at: "2026-11-30T11:20:00Z", trigger: "New deal", test: false, waits: true },
	{ workflow: "event-signups", at: "2026-11-30T10:12:00Z", trigger: "New form response", test: false, fail: renamedSheet },
	{ workflow: "new-hire", at: "2026-11-30T09:30:00Z", trigger: "New form response", test: false },
	{ workflow: "pipeline-digest", at: "2026-11-30T09:00:00Z", trigger: "Schedule", test: false },
	{ workflow: "support-summary", at: "2026-11-30T08:30:00Z", trigger: "Schedule", test: false },
	{ workflow: "failed-payment", at: "2026-11-30T03:05:00Z", trigger: "Payment failed", test: false, fail: rateLimit, autoreplay: "failed" },
	{ workflow: "urgent-tickets", at: "2026-11-30T02:20:00Z", trigger: "New ticket", test: false, fail: timeout, autoreplay: "succeeded" },
	{ workflow: "urgent-tickets", at: "2026-11-29T18:45:00Z", trigger: "New ticket", test: false },
	{ workflow: "deal-invoice", at: "2026-11-29T16:02:00Z", trigger: "New deal", test: false, sample: "deal-90" },
	{ workflow: "event-signups", at: "2026-11-29T15:40:00Z", trigger: "New form response", test: false, fail: renamedSheet },
	{ workflow: "urgent-tickets", at: "2026-11-29T09:05:00Z", trigger: "New ticket", test: false, sample: "t-40912" },
	{ workflow: "support-summary", at: "2026-11-29T08:30:00Z", trigger: "Schedule", test: false },
	{ workflow: "failed-payment", at: "2026-11-28T14:22:00Z", trigger: "Payment failed", test: false },
	{ workflow: "urgent-tickets", at: "2026-11-28T12:30:00Z", trigger: "New ticket", test: false },
	{ workflow: "deal-invoice", at: "2026-11-28T10:40:00Z", trigger: "New deal", test: false, fail: noEmail },
	{ workflow: "support-summary", at: "2026-11-28T08:30:00Z", trigger: "Schedule", test: false },
	{ workflow: "meeting-prep", at: "2026-11-27T14:00:00Z", trigger: "Event starting soon", test: false },
	{ workflow: "deal-invoice", at: "2026-11-27T14:15:00Z", trigger: "New deal", test: false },
	{ workflow: "event-signups", at: "2026-11-27T11:00:00Z", trigger: "New form response", test: false },
	{ workflow: "support-summary", at: "2026-11-27T08:30:00Z", trigger: "Schedule", test: false },
	{ workflow: "meeting-prep", at: "2026-11-26T10:00:00Z", trigger: "Event starting soon", test: false },
	{ workflow: "event-signups", at: "2026-11-26T16:20:00Z", trigger: "New form response", test: false },
	{ workflow: "deal-invoice", at: "2026-11-25T09:30:00Z", trigger: "New deal", test: false },
	{ workflow: "new-hire", at: "2026-11-24T09:12:00Z", trigger: "New form response", test: false },
	{ workflow: "pipeline-digest", at: "2026-11-23T09:00:00Z", trigger: "Schedule", test: false },
	{ workflow: "pipeline-digest", at: "2026-11-16T09:00:00Z", trigger: "Schedule", test: false },
	{ workflow: "pipeline-digest", at: "2026-11-09T09:00:00Z", trigger: "Schedule", test: false },
]

/** Workflows to start from. Each copies its steps from a sample workflow: the same ids, untested, with no account chosen. */
// Templates whose trigger listens at an address: a webhook and an inbox
const storeOrders: ReadonlyArray<Step> = [
	step({ id: "order", kind: "trigger", app: "webhook", event: "catch" }),
	step({ id: "post", kind: "action", app: "chat", event: "send-channel", fields: { channel: "#sales", message: "New order {{order.order}}", notify: "false" } }),
]
const billingInbox: ReadonlyArray<Step> = [
	step({ id: "mail", kind: "trigger", app: "email-in", event: "receive", fields: { fromContains: "", pull: "Invoice number = NW-4471\nAmount due = $1,290.00" } }),
	step({ id: "task", kind: "action", app: "tasks", event: "create-task", fields: { title: "Pay {{mail.invoice_number}}: {{mail.amount_due}} (from {{mail.from}})" } }),
]

// Each new ticket sorted by an AI step, with test cases on two models, then posted where it belongs
const ticketSorting: ReadonlyArray<Step> = [
	step({ id: "ticket", kind: "trigger", app: "helpdesk", event: "new-ticket", account: "helpdesk-support" }),
	step({ id: "sort", kind: "action", app: "ai", event: "classify", title: "Sort the ticket", fields: {
		input: "{{ticket.subject}}", labels: "billing, bug, demo", knowledge: "none", retries: "1", model: "standard", caseModels: "fast",
		cases: "I was charged twice this month\n=> billing\n---\nThe app crashes when I tap save\n=> bug\n---\nCan we see it before we buy?\n=> demo",
	} }),
	step({ id: "post", kind: "action", app: "chat", event: "send-channel", account: "chat-northwind", fields: { channel: "#support", message: "New {{sort.label}} ticket from {{ticket.customer}}: {{ticket.subject}}\n{{ticket.url}}", notify: "false" } }),
]

export const seedTemplates: ReadonlyArray<{ readonly template: WorkflowTemplate; readonly steps: ReadonlyArray<Step> }> = [
	{ template: { id: "team-0", title: "Escalate with an on-call task", description: "Our way: urgent tickets go to #support-urgent and open a task for whoever is on call.", category: "Support", apps: ["Help Desk", "Team Chat", "Task Board"], steps: 4, uses: 0, team: { author: "Priya Sethi", at: "2026-11-21T16:10:00Z", canRemove: true } }, steps: urgentTickets },
	{ template: { id: "route-leads", title: "Route new leads by company size", description: "Big companies go to sales with a CRM contact; everyone else gets a reply.", category: "Sales", apps: ["Forms", "Pipeline CRM", "Team Chat", "Mail"], steps: 6, uses: 18_400 }, steps: leadIntake.filter((s) => s.id !== "log") },
	{ template: { id: "invoice-deals", title: "Invoice won deals", description: "Draft an invoice when a deal is won and post it for finance.", category: "Finance", apps: ["Pipeline CRM", "Approval", "Billing", "Team Chat"], steps: 5, uses: 9_120 }, steps: dealInvoice },
	{ template: { id: "dunning", title: "Follow up on failed payments", description: "Email the customer after a declined card and flag the account as at risk.", category: "Finance", apps: ["Billing", "Mail", "Pipeline CRM"], steps: 4, uses: 7_310 }, steps: failedPayment },
	{ template: { id: "escalate", title: "Escalate urgent tickets", description: "Post urgent tickets where the team will see them, and open a follow-up task.", category: "Support", apps: ["Help Desk", "Team Chat", "Task Board"], steps: 4, uses: 12_650 }, steps: urgentTickets },
	{ template: { id: "sort-tickets", title: "Sort tickets with AI", description: "An AI step labels each new ticket, tested on sample tickets first, then posts it to #support.", category: "Support", apps: ["Help Desk", "AI", "Team Chat"], steps: 3, uses: 4_870 }, steps: ticketSorting },
	{ template: { id: "support-digest", title: "Daily support summary", description: "Each morning, post the open ticket count and the longest wait.", category: "Support", apps: ["Help Desk", "Team Chat"], steps: 3, uses: 5_480 }, steps: supportSummary },
	{ template: { id: "event-sheet", title: "Event sign-ups to a sheet", description: "Add each sign-up to a sheet and send a confirmation email.", category: "Operations", apps: ["Forms", "Sheets", "Mail"], steps: 3, uses: 21_030 }, steps: eventSignups },
	{ template: { id: "onboarding", title: "Welcome new hires", description: "Open the laptop task, book the welcome call and say hello in chat.", category: "Operations", apps: ["Forms", "Task Board", "Calendar", "Team Chat"], steps: 4, uses: 3_950 }, steps: newHire },
	{ template: { id: "churn", title: "Tell the owner when a customer cancels", description: "Mark the contact churned and message the account owner.", category: "Customer success", apps: ["Billing", "Pipeline CRM", "Team Chat"], steps: 3, uses: 6_270 }, steps: churn },
	{ template: { id: "store-orders", title: "Post store orders to chat", description: "Your store posts each order to the workflow’s address; it goes to #sales.", category: "Sales", apps: ["Webhooks", "Team Chat"], steps: 2, uses: 8_830 }, steps: storeOrders },
	{ template: { id: "billing-inbox", title: "Turn billing emails into tasks", description: "Forward billing mail to the workflow’s address; each one becomes a task.", category: "Operations", apps: ["Email in", "Task Board"], steps: 2, uses: 2_140 }, steps: billingInbox },
	{ template: { id: "digest", title: "Weekly pipeline digest", description: "Every Monday, post who added the most contacts last week.", category: "Sales", apps: ["Pipeline CRM", "Team Chat"], steps: 4, uses: 4_410 }, steps: digest },
]

export const seedConversations: Readonly<Record<string, ReadonlyArray<ConversationMessage>>> = {
	"lead-intake": [
		{ id: "ask-0", actor: builder, at: "2026-11-30T13:40:00Z", body: "Make sure sales hears about every big lead, and stop the reply failing." },
		{ id: "answer-0", actor: assistant, at: "2026-11-30T13:40:00Z", reasoning: { seconds: 5 },
			body: "The last test failed at the reply: the Mail account’s sign-in expired, so reconnect it. I’d also use the work email for contacts, and post big leads where the account team reads them." },
	],
}

// Each proposal changes one field of one step; accepting applies `after`, undo restores `before`.
export const seedProposals: Readonly<Record<string, ReadonlyArray<{ readonly field: string; readonly change: ProposedChange }>>> = {
	"lead-intake": [
		{
			field: "email",
			change: {
				id: "work-email", title: "Use the work email for contacts", status: "proposed",
				target: { id: "contact", label: "Step 3A.1 · Create contact" },
				change: { _tag: "Diff", kind: "code", before: "{{form.email}}", after: "{{form.work_email}}" },
			},
		},
		{
			field: "channel",
			change: {
				id: "accounts-channel", title: "Post big leads in #new-accounts", status: "proposed",
				target: { id: "notify", label: "Step 3A.2 · Send channel message" },
				change: { _tag: "Diff", kind: "code", before: "#sales", after: "#new-accounts" },
			},
		},
	],
}

/** Events that arrived while a workflow was off, kept until someone runs or discards them, oldest first. */
export const seedHeld: Readonly<Record<string, ReadonlyArray<{ readonly id: string; readonly at: string; readonly label: string; readonly cause: "off" | "send"; readonly values: Readonly<Record<string, string>> }>>> = {
	"churn-alert": [
		{ id: "held-1", at: "2026-11-29T16:40:00Z", label: "Kestrel Labs canceled", cause: "off", values: { customer: "Kestrel Labs", email: "finance@kestrel.example", mrr: "1290" } },
		{ id: "held-2", at: "2026-11-30T09:15:00Z", label: "Harbor Co canceled", cause: "off", values: { customer: "Harbor Co", email: "ops@harbor.example", mrr: "240" } },
	],
}

/** Versions published with a step on someone else's account, still waiting for that owner's yes. */
export const seedYesAsks: ReadonlyArray<{ readonly workflow: string; readonly step: string; readonly askedBy: string; readonly at: string }> = [
	{ workflow: "failed-payment", step: "email", askedBy: "priya", at: "2026-11-30T09:10:00Z" },
]

/** Yeses given with limits: so many runs, or until a day. */
export const seedYesLimits: ReadonlyArray<{ readonly workflow: string; readonly account: string; readonly usesLeft?: number; readonly usesGranted?: number; readonly expiresAt?: string }> = [
	{ workflow: "event-signups", account: "mail-team", expiresAt: "2026-12-31T17:00:00Z" },
	{ workflow: "urgent-tickets", account: "tasks-ops", usesLeft: 7, usesGranted: 20 },
]
