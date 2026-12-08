import { Query } from "effect/ui"
import { Schema } from "effect"
import { IsoDate } from "../../../dates/DateMath.ts"
import { Actor } from "../../../domain/Actor.ts"
import type { Item, Property, PropertyOption } from "../../../domain/Record.ts"
import { Value } from "../../../domain/Record.ts"
import { ActivityEntry } from "../../../domain/Activity.ts"
import { MessageAttachment } from "../../../Conversation.core.ts"

// The helpdesk's nouns. A ticket is one customer's question, from the first message to the answer
// that solved it: the conversation (the customer's messages, the team's public replies and its
// internal notes), who owns it, and the SLA clock it runs against. Customers belong to orgs, which
// carry the plan and what they've paid. Statuses, priorities, SLA targets and the team are
// configuration the app owns; change them here and the queue, the ticket, the reports and the
// pickers follow.

export const Status = /* @__PURE__ */ Schema.Literals(["new", "open", "pending", "hold", "solved"])
export type Status = typeof Status.Type

export const statuses: ReadonlyArray<{ readonly value: Status; readonly label: string; readonly color: string; readonly progress: number }> = [
	{ value: "new", label: "New", color: "#f59e0b", progress: 0 },
	{ value: "open", label: "Open", color: "#ef4444", progress: 0.5 },
	{ value: "pending", label: "Pending", color: "#3b82f6", progress: 0.5 },
	{ value: "hold", label: "On hold", color: "#a1a1aa", progress: 0.5 },
	{ value: "solved", label: "Solved", color: "#22c55e", progress: 1 },
]
export const statusLabel = (value: string) => statuses.find((s) => s.value === value)?.label ?? value
/** Waiting on the team: the SLA clock runs. */
export const isActive = (status: Status) => status === "new" || status === "open"
/** Waiting on the customer or someone else: the SLA clock stops. */
export const isPaused = (status: Status) => status === "pending" || status === "hold"

export const Priority = /* @__PURE__ */ Schema.Literals(["low", "normal", "high", "urgent"])
export type Priority = typeof Priority.Type
export const priorities: ReadonlyArray<{ readonly value: Priority; readonly label: string; readonly level: number }> = [
	{ value: "urgent", label: "Urgent", level: 3 },
	{ value: "high", label: "High", level: 3 },
	{ value: "normal", label: "Normal", level: 2 },
	{ value: "low", label: "Low", level: 1 },
]
export const priorityLabel = (value: string) => priorities.find((p) => p.value === value)?.label ?? value

export const ChannelId = /* @__PURE__ */ Schema.Literals(["email", "chat", "form"])
export type ChannelId = typeof ChannelId.Type
export const channelLabels: Record<ChannelId, string> = { email: "Email", chat: "Chat", form: "Web form" }

export const Plan = /* @__PURE__ */ Schema.Literals(["free", "starter", "team", "business"])
export type Plan = typeof Plan.Type
export const planLabels: Record<Plan, string> = { free: "Free", starter: "Starter", team: "Team", business: "Business" }

/** Someone on the support team. */
export const Agent = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	name: Schema.String,
	email: Schema.String,
	role: Schema.Literals(["admin", "agent"]),
	/** the groups they take tickets for */
	groups: Schema.Array(Schema.String),
})
export type Agent = typeof Agent.Type

export const Group = /* @__PURE__ */ Schema.Struct({ id: Schema.String, name: Schema.String })
export type Group = typeof Group.Type

/** The team. The sample signs in as Ana; a backend knows who's signed in. */
export const team: ReadonlyArray<Agent> = [
	{ id: "ana", name: "Ana Lima", email: "ana@fernhill.example", role: "admin", groups: ["support", "billing"] },
	{ id: "dana", name: "Dana Okoye", email: "dana@fernhill.example", role: "agent", groups: ["support"] },
	{ id: "theo", name: "Theo Park", email: "theo@fernhill.example", role: "agent", groups: ["technical"] },
	{ id: "priya", name: "Priya Shah", email: "priya@fernhill.example", role: "agent", groups: ["billing"] },
	{ id: "marcus", name: "Marcus Bell", email: "marcus@fernhill.example", role: "agent", groups: ["support"] },
	{ id: "lena", name: "Lena Novak", email: "lena@fernhill.example", role: "agent", groups: ["technical", "support"] },
]
export const me = team[0]!
export const groups: ReadonlyArray<Group> = [
	{ id: "support", name: "Support" },
	{ id: "billing", name: "Billing" },
	{ id: "technical", name: "Technical" },
]
export const agentName = (id: string | null) => team.find((t) => t.id === id)?.name ?? "Unassigned"
export const firstName = (name: string) => name.split(/\s+/u)[0] ?? name

export const Org = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	name: Schema.String,
	domain: Schema.String,
	plan: Plan,
	seats: Schema.Number,
	/** everything they've paid, in dollars */
	lifetimeValue: Schema.Number,
	/** the day they became a customer */
	since: IsoDate,
	notes: Schema.String,
})
export type Org = typeof Org.Type

export const Customer = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	name: Schema.String,
	email: Schema.String,
	org: Schema.NullOr(Schema.String),
	/** what they do there: "Owner", "Front desk" */
	title: Schema.String,
	phone: Schema.NullOr(Schema.String),
	/** where they are, for their local time */
	timeZone: Schema.String,
	city: Schema.String,
})
export type Customer = typeof Customer.Type

/** How far a ticket is from breaking its SLA: the next target it has to meet. */
export const SlaClock = /* @__PURE__ */ Schema.Struct({
	kind: Schema.Literals(["first-reply", "next-reply", "resolution"]),
	/** an ISO time */
	due: Schema.String,
	/** the target's length in minutes, so "at risk" scales with it */
	minutes: Schema.Number,
})
export type SlaClock = typeof SlaClock.Type
export const slaKindLabels: Record<SlaClock["kind"], string> = { "first-reply": "First reply", "next-reply": "Next reply", resolution: "Resolution" }

export const Satisfaction = /* @__PURE__ */ Schema.Struct({
	/** null while the survey waits for an answer */
	rating: Schema.NullOr(Schema.Literals(["good", "bad"])),
	comment: Schema.String,
	/** when the survey went out, or when it was answered */
	at: Schema.String,
})
export type Satisfaction = typeof Satisfaction.Type

export const Ticket = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	subject: Schema.String,
	status: Status,
	priority: Priority,
	channel: ChannelId,
	requester: Schema.String,
	assignee: Schema.NullOr(Schema.String),
	group: Schema.NullOr(Schema.String),
	tags: Schema.Array(Schema.String),
	createdAt: Schema.String,
	updatedAt: Schema.String,
	/** a date the team promised */
	due: Schema.NullOr(IsoDate),
	/** the team's first public reply */
	firstReplyAt: Schema.NullOr(Schema.String),
	solvedAt: Schema.NullOr(Schema.String),
	/** when the customer wrote last, while the team hasn't answered */
	awaitingSince: Schema.NullOr(Schema.String),
	/** the newest message's first words */
	preview: Schema.String,
	messages: Schema.Number,
	satisfaction: Schema.NullOr(Satisfaction),
	/** merged into another ticket: this one is closed and points there */
	mergedInto: Schema.NullOr(Schema.String),
	/** the next SLA target, or null when the clock is stopped (pending, on hold, solved) */
	sla: Schema.NullOr(SlaClock),
})
export type Ticket = typeof Ticket.Type

export const PostKind = /* @__PURE__ */ Schema.Literals(["customer", "reply", "note"])
export type PostKind = typeof PostKind.Type

/** One message on a ticket: the customer's, a public reply, or an internal note only the team sees. */
export const Post = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	ticket: Schema.String,
	kind: PostKind,
	actor: Actor,
	/** Markdown */
	body: Schema.String,
	at: Schema.String,
	attachments: Schema.Array(MessageAttachment),
	/** how a customer's message arrived */
	via: Schema.NullOr(ChannelId),
	/** moved here from a merged ticket */
	mergedFrom: Schema.NullOr(Schema.String),
})
export type Post = typeof Post.Type

/** A reply the assistant drafted from the knowledge base, with the articles it read. */
export const Suggestion = /* @__PURE__ */ Schema.Struct({
	body: Schema.String,
	sources: Schema.Array(Schema.Struct({ id: Schema.String, title: Schema.String })),
	reason: Schema.String,
})
export type Suggestion = typeof Suggestion.Type

/** A teammate on the ticket right now. */
export const Viewer = /* @__PURE__ */ Schema.Struct({ id: Schema.String, name: Schema.String, replying: Schema.Boolean })
export type Viewer = typeof Viewer.Type

export const TicketDetail = /* @__PURE__ */ Schema.Struct({
	ticket: Ticket,
	posts: Schema.Array(Post),
	requester: Customer,
	org: Schema.NullOr(Org),
	/** the requester's other tickets, newest first */
	history: Schema.Array(Ticket),
	/** what changed and who changed it */
	events: Schema.Array(ActivityEntry),
	suggestion: Schema.NullOr(Suggestion),
	/** an open ticket that looks like the same question */
	duplicate: Schema.NullOr(Schema.Struct({ id: Schema.String, subject: Schema.String, reason: Schema.String })),
})
export type TicketDetail = typeof TicketDetail.Type

/** A canned reply. `{{customer.first_name}}` and the other variables fill in where it's used. */
export const Macro = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	name: Schema.String,
	body: Schema.String,
	/** the status the ticket takes when the reply goes out; null leaves it */
	status: Schema.NullOr(Status),
	/** tags the ticket gets */
	tags: Schema.Array(Schema.String),
})
export type Macro = typeof Macro.Type

export const macroVariables: ReadonlyArray<{ readonly name: string; readonly description: string }> = [
	{ name: "customer.first_name", description: "The requester’s first name" },
	{ name: "customer.name", description: "The requester’s full name" },
	{ name: "org.name", description: "The requester’s organization" },
	{ name: "agent.first_name", description: "Your first name" },
	{ name: "ticket.id", description: "The ticket number" },
]

/** Fills a macro's variables; a variable it doesn't know stays as written, so it's caught before sending. */
/** A macro's or an article's words after what's typed, a blank line between. */
export const appendReply = (current: string, addition: string) => (current.trim() === "" ? addition : `${current.trimEnd()}\n\n${addition}`)

export const fillMacro = (body: string, context: { readonly customer: string; readonly org: string | null; readonly agent: string; readonly ticket: string }) =>
	body.replace(/\{\{\s*([a-z_.]+)\s*\}\}/gu, (whole, name: string) => {
		switch (name) {
			case "customer.first_name": return firstName(context.customer)
			case "customer.name": return context.customer
			case "org.name": return context.org ?? "your team"
			case "agent.first_name": return firstName(context.agent)
			case "ticket.id": return `#${context.ticket}`
			default: return whole
		}
	})

/** Variables left in a reply, unfilled: `{{custmer.name}}`. */
export const unfilled = (body: string) => [...body.matchAll(/\{\{[^}]*\}\}/gu)].map((m) => m[0])

export const ArticleStatus = /* @__PURE__ */ Schema.Literals(["draft", "published"])
export const Article = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	title: Schema.String,
	section: Schema.String,
	/** Markdown */
	body: Schema.String,
	status: ArticleStatus,
	updatedAt: Schema.String,
	author: Schema.String,
	views: Schema.Number,
	/** the share of readers who found it helpful, 0 to 1; null before anyone voted */
	helpful: Schema.NullOr(Schema.Number),
})
export type Article = typeof Article.Type
export const sections = ["Getting started", "Bookings and calendar", "Billing and plans", "Payments and payouts", "Account and security", "Integrations"] as const
/** Where an article lives on the public help center, for links in replies. */
export const articleUrl = (article: Pick<Article, "id" | "title">) =>
	`https://help.fernhill.example/articles/${article.id}-${article.title.toLowerCase().replace(/[^a-z0-9]+/gu, "-").replace(/^-|-$/gu, "")}`

/** Targets for one priority, in minutes. */
export const SlaPolicy = /* @__PURE__ */ Schema.Struct({ priority: Priority, firstReply: Schema.Number, nextReply: Schema.Number, resolution: Schema.Number })
export type SlaPolicy = typeof SlaPolicy.Type

export const Channel = /* @__PURE__ */ Schema.Struct({
	id: ChannelId,
	label: Schema.String,
	/** where customers reach it */
	address: Schema.String,
	description: Schema.String,
	on: Schema.Boolean,
})
export type Channel = typeof Channel.Type

export const Settings = /* @__PURE__ */ Schema.Struct({
	slas: Schema.Array(SlaPolicy),
	macros: Schema.Array(Macro),
	team: Schema.Array(Agent),
	invitations: Schema.Array(Schema.Struct({ id: Schema.String, email: Schema.String, role: Schema.String })),
	channels: Schema.Array(Channel),
})
export type Settings = typeof Settings.Type

/** One ticket reduced to what reports count: when it came in, how fast it was answered and solved, and the rating. */
export const TicketFact = /* @__PURE__ */ Schema.Struct({
	createdAt: Schema.String,
	channel: ChannelId,
	/** minutes to the first public reply; null while unanswered */
	firstReply: Schema.NullOr(Schema.Number),
	solvedAt: Schema.NullOr(Schema.String),
	rating: Schema.NullOr(Schema.Literals(["good", "bad"])),
})
export type TicketFact = typeof TicketFact.Type

export const CustomerDetail = /* @__PURE__ */ Schema.Struct({ customer: Customer, org: Schema.NullOr(Org), tickets: Schema.Array(Ticket) })
export type CustomerDetail = typeof CustomerDetail.Type
export const OrgDetail = /* @__PURE__ */ Schema.Struct({ org: Org, people: Schema.Array(Customer), tickets: Schema.Array(Ticket) })
export type OrgDetail = typeof OrgDetail.Type

export class HelpdeskNotFound extends Schema.TaggedError<HelpdeskNotFound>()("HelpdeskNotFound", {
	kind: Schema.Literals(["ticket", "customer", "org", "article", "macro"]),
	id: Schema.String,
}) {}

export class HelpdeskRefused extends Schema.TaggedError<HelpdeskRefused>()("HelpdeskRefused", { reason: Schema.String }) {}

/** Every query reads the one sample desk; every write invalidates it. */
export const HelpdeskTag = Query.Tag("helpdesk/desk")

/** A reply or a note, as the composer sends it. */
export const NewPost = /* @__PURE__ */ Schema.Struct({
	ticket: Schema.String,
	kind: Schema.Literals(["reply", "note"]),
	body: Schema.String,
	attachments: Schema.Array(MessageAttachment),
	/** the status the ticket takes with it ("Send and set Pending"); null leaves it */
	status: Schema.NullOr(Status),
	/** tags a macro adds */
	tags: Schema.Array(Schema.String),
})
export type NewPost = typeof NewPost.Type

export const TicketEdit = /* @__PURE__ */ Schema.Struct({ id: Schema.String, key: Schema.String, value: Value })
export type TicketEdit = typeof TicketEdit.Type

// --- the SLA clock --------------------------------------------------------------------------------

const MINUTE = 60_000

/**
 * The target a ticket must meet next. The first reply runs from when it came in; once answered, the
 * next reply runs from the customer's newest unanswered message; resolution runs from creation. The
 * clock stops while the ticket waits on the customer (pending, on hold), and once it's solved.
 * Targets count calendar time; a backend with business hours computes `due` its own way.
 */
export const slaOf = (ticket: Omit<Ticket, "sla">, policies: ReadonlyArray<SlaPolicy>): SlaClock | null => {
	if (!isActive(ticket.status) || ticket.mergedInto !== null) return null
	const policy = policies.find((p) => p.priority === ticket.priority)
	if (policy === undefined) return null
	const at = (iso: string, minutes: number) => new Date(Date.parse(iso) + minutes * MINUTE).toISOString()
	const clocks: Array<SlaClock> = [{ kind: "resolution", due: at(ticket.createdAt, policy.resolution), minutes: policy.resolution }]
	if (ticket.firstReplyAt === null) clocks.push({ kind: "first-reply", due: at(ticket.createdAt, policy.firstReply), minutes: policy.firstReply })
	else if (ticket.awaitingSince !== null) clocks.push({ kind: "next-reply", due: at(ticket.awaitingSince, policy.nextReply), minutes: policy.nextReply })
	return clocks.reduce((a, b) => (Date.parse(b.due) < Date.parse(a.due) ? b : a))
}

/** Where a clock stands at `now`: met in time with room, at risk (the last quarter, or under an hour), or breached. */
export const slaState = (clock: SlaClock, now: string): "ok" | "risk" | "breached" => {
	const left = Date.parse(clock.due) - Date.parse(now)
	if (left < 0) return "breached"
	return left < Math.min(60 * MINUTE, clock.minutes * MINUTE * 0.25) || left < 15 * MINUTE ? "risk" : "ok"
}

/** "45m", "3h 05m", "2d 4h"; a breach reads "−12m". Never rounds a breach down to zero. */
export const slaText = (clock: SlaClock, now: string) => {
	const ms = Date.parse(clock.due) - Date.parse(now)
	const sign = ms < 0 ? "−" : ""
	const minutes = Math.max(ms < 0 ? 1 : 0, Math.floor(Math.abs(ms) / MINUTE))
	if (minutes === 0) return "<1m"
	if (minutes < 60) return `${sign}${minutes}m`
	const hours = Math.floor(minutes / 60)
	if (hours < 24) return hours >= 10 ? `${sign}${hours}h` : `${sign}${hours}h ${String(minutes % 60).padStart(2, "0")}m`
	return `${sign}${Math.floor(hours / 24)}d ${hours % 24}h`
}

/** The clock in words, for a screen reader or a tooltip: "First reply due in 45m", "Next reply overdue by 12m". */
export const slaSentence = (clock: SlaClock, now: string) => {
	const text = slaText(clock, now).replace("−", "")
	return slaState(clock, now) === "breached" ? `${slaKindLabels[clock.kind]} overdue by ${text}` : `${slaKindLabels[clock.kind]} due in ${text}`
}

// --- the queue's views ----------------------------------------------------------------------------

export const QueueView = /* @__PURE__ */ Schema.Literals(["unassigned", "mine", "open", "breaching", "pending", "solved"])
export type QueueView = typeof QueueView.Type

export const queueViews: ReadonlyArray<{ readonly id: QueueView; readonly label: string; readonly empty: string; readonly hint: string }> = [
	{ id: "unassigned", label: "Unassigned", empty: "Nothing waiting for an owner", hint: "New tickets land here until someone takes them." },
	{ id: "mine", label: "Mine", empty: "Nothing on your plate", hint: "Tickets assigned to you show here until they’re solved." },
	{ id: "open", label: "All open", empty: "No open tickets", hint: "Every new and open ticket shows here." },
	{ id: "breaching", label: "Breaching SLA", empty: "No SLA breaches", hint: "Tickets past an SLA target show here, oldest breach first." },
	{ id: "pending", label: "Pending", empty: "Nothing waiting on customers", hint: "Tickets waiting on the customer or someone else show here." },
	{ id: "solved", label: "Solved", empty: "Nothing solved yet", hint: "Solved tickets stay here, with the customer’s rating." },
]

/** Whether a ticket belongs in a view, for the signed-in agent at `now`. */
export const inView = (view: QueueView, ticket: Ticket, agent: string, now: string): boolean => {
	switch (view) {
		case "unassigned": return isActive(ticket.status) && ticket.assignee === null
		case "mine": return ticket.assignee === agent && ticket.status !== "solved"
		case "open": return isActive(ticket.status)
		case "breaching": return ticket.sla !== null && slaState(ticket.sla, now) === "breached"
		case "pending": return isPaused(ticket.status)
		case "solved": return ticket.status === "solved"
	}
}

/** A view's tickets in working order: the nearest SLA first, then the oldest; solved ones newest first. */
export const queueOrder = (view: QueueView, tickets: ReadonlyArray<Ticket>, agent: string, now: string): ReadonlyArray<Ticket> => {
	const shown = tickets.filter((t) => inView(view, t, agent, now))
	if (view === "solved") return [...shown].sort((a, b) => (b.solvedAt ?? b.updatedAt).localeCompare(a.solvedAt ?? a.updatedAt))
	if (view === "pending") return [...shown].sort((a, b) => a.updatedAt.localeCompare(b.updatedAt))
	return [...shown].sort((a, b) => {
		const da = a.sla === null ? Number.POSITIVE_INFINITY : Date.parse(a.sla.due)
		const db = b.sla === null ? Number.POSITIVE_INFINITY : Date.parse(b.sla.due)
		return da - db || a.createdAt.localeCompare(b.createdAt)
	})
}

/** How a queue can be ordered: its working order (the nearest SLA first), by age, or by priority. */
export const QueueSort = /* @__PURE__ */ Schema.Literals(["sla", "newest", "oldest", "priority"])
export type QueueSort = typeof QueueSort.Type
export const queueSorts: ReadonlyArray<{ readonly value: QueueSort; readonly label: string }> = [
	{ value: "sla", label: "Next SLA" },
	{ value: "newest", label: "Newest" },
	{ value: "oldest", label: "Oldest" },
	{ value: "priority", label: "Priority" },
]
const priorityRank = { urgent: 0, high: 1, normal: 2, low: 3 } as const

/** A view's tickets, already in working order, in `sort`'s order. */
export const sortQueue = (tickets: ReadonlyArray<Ticket>, sort: QueueSort): ReadonlyArray<Ticket> => {
	switch (sort) {
		case "sla": return tickets
		case "newest": return [...tickets].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
		case "oldest": return [...tickets].sort((a, b) => a.createdAt.localeCompare(b.createdAt))
		case "priority": return [...tickets].sort((a, b) => priorityRank[a.priority] - priorityRank[b.priority])
	}
}

/** The tickets `query` finds by number ("#4820" or "4820"), subject, newest words, or the requester's name or email. */
export const searchQueue = (tickets: ReadonlyArray<Ticket>, query: string, customers: ReadonlyArray<Customer>): ReadonlyArray<Ticket> => {
	const needle = query.trim().toLowerCase().replace(/^#/u, "")
	if (needle === "") return tickets
	const names = new Map(customers.map((c) => [c.id, `${c.name} ${c.email}`.toLowerCase()]))
	return tickets.filter((t) => `${t.id} ${t.subject} ${t.preview}`.toLowerCase().includes(needle) || (names.get(t.requester) ?? "").includes(needle))
}

/** The tickets `ticket` can merge into: the same requester's first, then the newest; a search finds any by number or subject. */
export const mergeCandidates = (tickets: ReadonlyArray<Ticket>, ticket: Ticket, query: string): ReadonlyArray<Ticket> => {
	const needle = query.trim().toLowerCase().replace(/^#/u, "")
	return tickets
		.filter((t) => t.id !== ticket.id && t.mergedInto === null)
		.sort((a, b) => Number(b.requester === ticket.requester) - Number(a.requester === ticket.requester) || b.createdAt.localeCompare(a.createdAt))
		.filter((t) => needle === "" ? t.requester === ticket.requester || t.status !== "solved" : `${t.id} ${t.subject}`.toLowerCase().includes(needle))
		.slice(0, 30)
}

// --- tickets as records, for the List and the pickers ---------------------------------------------

const toneOf = { ok: "gray", risk: "orange", breached: "red" } as const

/**
 * The fields a ticket row shows. The SLA is a read-only choice per ticket, in due order, so sorting
 * by it puts the nearest breach first and its pill takes the clock's color.
 */
export const ticketFields = (options: {
	readonly tickets: ReadonlyArray<Ticket>
	readonly customers: ReadonlyArray<Customer>
	readonly tags: ReadonlyArray<string>
	readonly now: string
}): ReadonlyArray<Property> => {
	const timed = options.tickets.filter((t) => t.sla !== null).sort((a, b) => Date.parse(a.sla!.due) - Date.parse(b.sla!.due))
	const slaOptions: Array<PropertyOption> = timed.map((t) => ({ value: t.id, label: slaText(t.sla!, options.now), tone: toneOf[slaState(t.sla!, options.now)] }))
	return [
		{ key: "priority", label: "Priority", kind: "select", options: priorities.map((p) => ({ value: p.value, label: p.label, glyph: { _tag: "Bars", level: p.level, alert: p.value === "urgent", label: p.label } })) },
		{ key: "status", label: "Status", kind: "select", options: statuses.map((s) => ({ value: s.value, label: s.label, glyph: { _tag: "Ring", color: s.color, progress: s.progress, label: s.label, ...(s.value === "solved" ? { mark: "check" as const } : {}), ...(s.value === "new" ? { dashed: true } : {}) } })) },
		{ key: "requester", label: "Requester", kind: "person", readOnly: "The customer who wrote in", options: options.customers.map((c) => ({ value: c.id, label: c.name, glyph: { _tag: "Person", id: c.id, name: c.name, agent: false } })) },
		{ key: "sla", label: "SLA", kind: "select", readOnly: "Set by the SLA policy for its priority", options: slaOptions, empty: "No SLA running", emptyAs: "blank" },
		{ key: "channel", label: "Channel", kind: "select", readOnly: "Where the customer wrote in", options: ChannelId.literals.map((c) => ({ value: c, label: channelLabels[c], glyph: { _tag: "Text", text: "", icon: c === "email" ? "mail" : c === "chat" ? "chat" : "form" } })) },
		{ key: "tags", label: "Tags", kind: "multiSelect", options: options.tags.map((t) => ({ value: t, label: t, tone: "gray" })) },
		{ key: "group", label: "Group", kind: "select", empty: "No group", options: groups.map((g) => ({ value: g.id, label: g.name })) },
		{ key: "assignee", label: "Assignee", kind: "person", empty: "Unassigned", options: team.map((t) => ({ value: t.id, label: t.name, glyph: { _tag: "Person", id: t.id, name: t.name, agent: false } })) },
	]
}

/** A ticket as a List row: its number, subject and newest words, its fields, and a tint while breaching. */
export const ticketItem = (ticket: Ticket, now: string, href: string): Item => ({
	id: ticket.id,
	prefix: `#${ticket.id}`,
	title: ticket.subject,
	note: ticket.preview,
	href,
	attention: ticket.sla !== null && slaState(ticket.sla, now) === "breached",
	values: {
		priority: ticket.priority,
		status: ticket.status,
		requester: ticket.requester,
		sla: ticket.sla === null ? null : ticket.id,
		channel: ticket.channel,
		tags: ticket.tags,
		group: ticket.group,
		assignee: ticket.assignee,
	},
})

/** Every tag on any ticket, and the ones macros add, sorted. */
export const knownTags = (tickets: ReadonlyArray<Ticket>, macros: ReadonlyArray<Macro>) =>
	[...new Set([...tickets.flatMap((t) => t.tags), ...macros.flatMap((m) => m.tags)])].sort((a, b) => a.localeCompare(b))
