import { Command, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { Careers } from "../../../../src/blocks/marketing/Careers.ts"
import { CustomerStory } from "../../../../src/blocks/marketing/CustomerStory.ts"
import { EmailCapture } from "../../../../src/blocks/marketing/EmailCapture.ts"
import { Legal } from "../../../../src/blocks/marketing/Legal.ts"
import { ProductShot } from "../../../../src/blocks/marketing/Section.ts"
import { Security } from "../../../../src/blocks/marketing/Security.ts"
import { type StatusComponent, StatusPage } from "../../../../src/blocks/marketing/StatusPage.ts"
import { accepted, Outcome, pending } from "../../../../src/domain/Outcome.ts"
import { IssueWorkspacePreview } from "../IssueWorkspace.ts"
import { Settle } from "../saas/sample.ts"
import { demo, start, still, worstCase } from "./sample.ts"
import { buildingIcon, globeIcon, listIcon, lockIcon, shieldIcon, usersIcon } from "../../../../src/blocks/saas/Icons.ts"

// The pages a company's site links to from its header and footer, for Tidewater: its status, one
// customer's story, careers, security and the terms.

const components: ReadonlyArray<StatusComponent> = [
	{ name: "Web app", description: "Issues, comments, views and search", uptime: "99.99%", now: "operational", days: { "2026-10-07": "degraded" } },
	{ name: "API and webhooks", description: "REST API, webhook delivery", uptime: "99.97%", now: "operational", days: { "2026-10-07": "degraded", "2026-11-18": "degraded" } },
	{ name: "Automations", description: "Rules and scheduled runs", uptime: "99.91%", now: "operational", days: { "2026-11-18": "outage", "2026-11-19": "degraded" } },
	{ name: "Agent", description: "Triage and proposed changes", uptime: "99.95%", now: "operational", days: { "2026-09-22": "degraded" } },
	{ name: "Email notifications", uptime: "100%", now: "operational", days: {} },
]

const SubscribeMessage = UiSchema.TaggedEnum({ RequestedSubscribe: { request: Schema.String }, Settled: { request: Schema.String } })

export const StatusPagePreview = Html.component({ name: "StatusPagePreview", model: Schema.Struct({ outcome: Schema.NullOr(Outcome) }), message: SubscribeMessage }).make({
	init: () => ({ outcome: null }),
	update: {
		RequestedSubscribe: ($, { request }) => $.evolve({ outcome: pending(request) }).run(Settle.make({ request, ms: 800 }).pipe(Command.map((request) => SubscribeMessage.Settled({ request })))),
		Settled: ($, { request }) => $.evolve({ outcome: accepted(request) }),
	},
	view: (h, { outcome }) =>
		StatusPage(h, {
			title: "Tidewater status",
			today: "2026-11-30",
			checked: "13:44 UTC",
			components: worstCase
				? [{ ...components[2]!, now: "outage" }, { ...components[0]!, name: "Single sign-on for workspaces on the Business plan, through any SAML identity provider", now: "degraded" }, ...components.slice(3)]
				: components,
			incidents: [
				{
					id: "2026-11-18",
					title: "Automation runs delayed by up to 40 minutes",
					date: "2026-11-18",
					impact: "outage",
					affects: ["Automations", "API and webhooks"],
					updates: [
						{ stage: "Resolved", time: "16:20 UTC", text: "The backlog is cleared and runs start within seconds again. Every delayed run ran once, in order; none were dropped." },
						{ stage: "Monitoring", time: "15:05 UTC", text: "The queue is draining at about 4,000 runs a minute. New runs still wait, now under 10 minutes." },
						{ stage: "Identified", time: "14:32 UTC", text: "A database upgrade at 14:00 slowed the queue that schedules runs. We rolled the upgrade back." },
						{ stage: "Investigating", time: "14:11 UTC", text: "Automation runs are starting late, by up to 40 minutes. Issues and the API are working." },
					],
					postmortem: { label: "Read what happened and what we changed", href: "#postmortem" },
				},
				{
					id: "2026-10-07",
					title: "Search slower than usual in the EU region",
					date: "2026-10-07",
					impact: "degraded",
					affects: ["Web app", "API and webhooks"],
					updates: [
						{ stage: "Resolved", time: "10:48 UTC", text: "Search answers in under 300 ms again. A full index rebuild had taken more of the cluster than planned; it now runs off-peak." },
						{ stage: "Investigating", time: "09:52 UTC", text: "Search in EU workspaces takes 3 to 5 seconds. Everything else works." },
					],
				},
			],
			subscribe: EmailCapture(h, {
				props: { id: "status-email", label: "Email", button: "Subscribe", placeholder: "you@company.com", done: "Subscribed. We’ll write to {email} when an incident starts and when it ends.", outcome },
				onEmit: { RequestedSubscribe: ({ request }) => SubscribeMessage.RequestedSubscribe({ request }) },
			}),
		}),
})

export const CustomerStoryPreview = still("CustomerStoryPreview", (h) =>
	CustomerStory(h, {
		customer: "Larkspur Studio",
		back: { label: "All customer stories", href: "#customers" },
		title: "How Larkspur Studio cut handoffs from a day to an hour",
		lede: "A 42-person product studio moved 31 client projects off spreadsheets and email in one week, and stopped writing status updates.",
		results: [
			{ value: "1 hour", label: "from a finished design to an engineer starting on it, down from a day" },
			{ value: "1 week", label: "to move 31 client projects over, with their history" },
			{ value: "5 hours", label: "a week each lead used to spend writing status updates" },
		],
		media: ProductShot(h, { label: "The issue list beside an open issue’s details", size: "laptop", children: IssueWorkspacePreview(h, { key: "issues" }) }),
		facts: [
			{ label: "Company", value: "Larkspur Studio, product design and engineering for clients" },
			{ label: "Team", value: "42 people in Porto and Berlin" },
			{ label: "Before", value: "A spreadsheet per client and a shared inbox" },
			{ label: "Plan", value: "Pro, since March 2026" },
		],
		parts: [
			{
				title: "Every client had its own spreadsheet",
				paragraphs: [
					"Larkspur runs eight to twelve client projects at a time. Each had a spreadsheet of tasks and a thread of email, and only the project lead knew which was current.",
					"A design was done when someone said so in a call. Engineers learned about it the next morning, from a weekly status note that took each lead most of a Friday afternoon.",
				],
			},
			{
				title: "One list, a view per client",
				paragraphs: [
					"Priya Raman’s team imported every spreadsheet in an afternoon, then spent the rest of the week mapping each client’s columns to shared fields: status, owner, client and due date.",
					"Now each client has a saved view, and an automation assigns the engineer on the project when a design moves to Ready. Clients see a read-only view instead of the Friday note.",
				],
			},
			{
				title: "What’s next",
				paragraphs: ["Larkspur is trying the agent on incoming client requests: it suggests the project, the owner and any duplicate, and a lead approves or changes its pick."],
			},
		],
		quote: { text: "We moved every client project over in a week. Handoffs went from a day to an hour.", name: "Priya Raman", role: "Head of Operations, Larkspur Studio" },
		primary: start,
		secondary: demo,
	}))

export const CareersPreview = still("CareersPreview", (h) =>
	Careers(h, {
		title: "Build a calmer tracker with us",
		lede: "Twenty-four people in six time zones, from our office in Lisbon or from home. We hire a few people a year, when a team needs one.",
		principles: [
			{ title: "Write it down", text: "Decisions live in a doc with its reasons, not in a call. You can catch up on any project without asking." },
			{ title: "Small teams own the result", text: "Three or four people per area, from first sketch to support tickets. No handoff to another team to ship." },
			{ title: "Three shared hours", text: "Meetings fit between 14:00 and 17:00 Lisbon time. The rest of the day is yours to arrange." },
			{ title: "Ship every week", text: "Small changes, behind a flag when needed. Most of what we build reaches customers within a week." },
		],
		benefits: [
			{ label: "Salary", value: "One band per role and level, published inside. No negotiating." },
			{ label: "Time off", value: "30 days a year, plus your local public holidays" },
			{ label: "Parental leave", value: "20 weeks fully paid, for every parent" },
			{ label: "Equipment", value: "A laptop of your choice and €1,500 for your desk and chair" },
			{ label: "Learning", value: "€1,000 a year for books, courses and conferences" },
			{ label: "Together", value: "The whole company meets in Lisbon twice a year; we pay travel" },
		],
		roles: worstCase
			? []
			: [
					{ title: "Senior Product Engineer, Search", team: "Engineering", location: "Remote, UTC−1 to UTC+3", href: "#search-engineer" },
					{ title: "Product Engineer, Automations", team: "Engineering", location: "Lisbon, or remote in Europe", href: "#automations-engineer" },
					{ title: "Product Designer, Agent", team: "Design", location: "Remote, UTC−1 to UTC+3", href: "#agent-designer" },
					{ title: "Support Engineer", team: "Customer Success", location: "Lisbon", href: "#support-engineer" },
				],
		open: { label: "Write to us anyway", href: "#jobs-email" },
	}))

export const SecurityPreview = still("SecurityPreview", (h) =>
	Security(h, {
		title: "Your work stays yours",
		lede: "What we do to keep your workspace safe, who else handles its data, and how to tell us about a problem.",
		primary: { label: "Request the SOC 2 report", href: "#soc2" },
		secondary: { label: "Read the security overview", href: "#overview" },
		practices: [
			{ icon: globeIcon, title: "Your region", text: "Data stays in the region you pick when you create the workspace: the United States or the European Union. Backups stay there too." },
			{ icon: lockIcon, title: "Encrypted everywhere", text: "TLS 1.2 or later in transit, AES-256 at rest. Keys sit in a managed key service and rotate every year." },
			{ icon: buildingIcon, title: "Single sign-on and SCIM", text: "SAML 2.0 with any identity provider on the Business plan. People you remove there lose access within a minute." },
			{ icon: listIcon, title: "Audit log", text: "Every sign-in, permission change and export, kept for a year. Download it as CSV or stream it to your own tools." },
			{ icon: usersIcon, title: "Staff access by permission", text: "Our support team sees your workspace only when you grant it, for 72 hours at most, and the audit log shows what they opened." },
			{ icon: shieldIcon, title: "Audited yearly", text: "SOC 2 Type II, most recently in September 2026. An outside firm tests the app and the API for weaknesses every spring." },
		],
		subprocessors: [
			{ name: "Stratus Hosting", purpose: "Servers, databases and backups", location: "Your region: Frankfurt or Virginia" },
			{ name: "Relay Mail", purpose: "Sending notification and sign-in emails", location: "United States" },
			{ name: "Ledger Payments", purpose: "Billing and invoices; never workspace content", location: "United States, European Union" },
			{ name: "Beacon Monitoring", purpose: "Error reports, with workspace content removed", location: "European Union" },
			{ name: "A language model provider", purpose: "Agent and search answers; never used to train models", location: "Your region" },
		],
		subprocessorsNote: "Updated November 12, 2026. We email workspace owners 30 days before adding one.",
		report: {
			email: "security@tidewater.example",
			text: "Found a way into data that isn’t yours? Write to us with the steps to reproduce it. Test only against your own workspace, and we won’t take legal action over research done in good faith.",
			promises: [
				"A person replies within one business day",
				"A fix or a plan within 30 days for anything serious",
				"Credit on this page, if you’d like it",
			],
		},
	}))

export const LegalPreview = still("LegalPreview", (h) =>
	Legal(h, {
		title: "Terms of service",
		updated: "2026-11-02",
		changeNote: "We added section 5, on the agent, and emailed workspace owners 30 days before it took effect.",
		current: "Terms",
		documents: [
			{ label: "Terms", href: "#terms" },
			{ label: "Privacy", href: "#privacy" },
			{ label: "Data processing", href: "#dpa" },
			{ label: "Cookies", href: "#cookies" },
		],
		sections: [
			{
				id: "account",
				title: "Your account",
				summary: "Keep your sign-in safe. The person who creates a workspace owns it for their company.",
				paragraphs: [
					"You must be at least 16 to use Tidewater. When you create a workspace for a company, you agree to these terms on its behalf, and the company is responsible for what its members do in it.",
					"Keep your password and sign-in methods to yourself. Tell us at security@tidewater.example if you think someone else has used your account.",
				],
			},
			{
				id: "content",
				title: "Your content",
				summary: "What you put in Tidewater stays yours. We use it only to run the service for you.",
				paragraphs: [
					"You own the issues, comments, files and other content in your workspace. You give us permission to store, copy and show it only as needed to run Tidewater for you, including backups and search.",
					"We don’t sell your content, and we don’t use it to train models.",
				],
			},
			{
				id: "use",
				title: "Acceptable use",
				summary: "Don’t break the law, other people’s systems or ours.",
				paragraphs: ["Don’t use Tidewater to store content you have no right to, to send spam, or to probe or overload our systems outside our vulnerability program. We may suspend a workspace that does, and we’ll tell its owner why."],
			},
			{
				id: "payment",
				title: "Payment and renewals",
				summary: "Paid plans renew until you cancel. Adding people adds seats, charged for the rest of the period.",
				paragraphs: [
					"Paid plans are billed per seat, monthly or yearly, in advance, and renew automatically. Seats you add mid-period are charged pro rata on the next invoice. Prices change only at renewal, with 30 days’ notice.",
					"If a payment fails, we retry for 14 days and email the billing contact before the workspace moves to the Free plan. Nothing is deleted.",
				],
			},
			{
				id: "agent",
				title: "The agent",
				summary: "The agent suggests; a person on your team decides. Check its work as you would a colleague’s.",
				paragraphs: [
					"The agent proposes labels, owners, replies and other changes. Nothing it proposes takes effect until a member of your workspace approves it, and every change can be undone.",
					"Its suggestions can be wrong. You are responsible for the changes you approve.",
				],
			},
			{
				id: "ending",
				title: "Cancelling and your data",
				summary: "Cancel any time. You can export everything, and we delete it 30 days after the workspace closes.",
				paragraphs: [
					"You can cancel from the billing page at any time; the plan runs to the end of the period you paid for. Export your data whenever you like, as CSV or JSON.",
					"When a workspace is deleted, we remove its content within 30 days, and from backups within 60.",
				],
			},
		],
		contact: { text: "Questions about these terms?", email: "legal@tidewater.example" },
	}))
