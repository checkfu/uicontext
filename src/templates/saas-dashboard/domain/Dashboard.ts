import { Query } from "effect/ui"
import { Schema } from "effect"
import { BillingPlan, Invoice, Notice } from "../../../domain/Saas.ts"
import { DateRange } from "../../../dates/DateMath.ts"
import { Member } from "../../../Members.core.ts"

// The dashboard's nouns. The company sells a subscription; its customers are accounts on a plan,
// paying a monthly amount (MRR) for seats. Every account has a health score, a timeline of what
// happened to it, and notes the team writes about it.

export const company = { name: "Tallyhawk", mark: "T" } as const

export const me = { id: "ada", name: "Ada Okafor", email: "ada@tallyhawk.example", title: "Head of Customer Success" } as const

export const Plan = /* @__PURE__ */ Schema.Literals(["Starter", "Growth", "Enterprise"])
export type Plan = typeof Plan.Type

export const AccountStatus = /* @__PURE__ */ Schema.Literals(["active", "trial", "past_due", "cancelling"])
export type AccountStatus = typeof AccountStatus.Type

export const statusLabel: Record<AccountStatus, string> = { active: "Active", trial: "Trial", past_due: "Past due", cancelling: "Cancelling" }

/** How each status reads as a badge. */
export const statusTone = { active: "success", trial: "info", past_due: "danger", cancelling: "warning" } as const satisfies Record<AccountStatus, string>

export const Customer = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	name: Schema.String,
	domain: Schema.String,
	plan: Plan,
	status: AccountStatus,
	/** what they pay a month, in USD */
	mrr: Schema.Number,
	/** what they paid a month 30 days ago */
	mrrBefore: Schema.Number,
	seats: Schema.Number,
	seatsUsed: Schema.Number,
	/** 0 to 100: usage, support load and payments, folded into one number */
	health: Schema.Number,
	owner: Schema.String,
	country: Schema.String,
	contact: Schema.Struct({ name: Schema.String, email: Schema.String }),
	signedUp: Schema.String,
	lastActive: Schema.String,
	/** a trial's last day */
	trialEnds: Schema.optional(Schema.String),
})
export type Customer = typeof Customer.Type

/** An account that may leave: poor health, a failed payment, or cancelling. */
export const atRisk = (c: Customer) => c.health < 50 || c.status === "past_due" || c.status === "cancelling"

export const ActivityKind = /* @__PURE__ */ Schema.Literals(["signup", "upgrade", "downgrade", "payment", "failed", "ticket", "login", "invite"])
export type ActivityKind = typeof ActivityKind.Type

/** The icon beside each kind of event in an account's timeline. */
export const activityIcon: Record<ActivityKind, "plus" | "chart" | "download" | "check" | "close" | "chat" | "person" | "people"> = {
	signup: "plus", upgrade: "chart", downgrade: "download", payment: "check", failed: "close", ticket: "chat", login: "person", invite: "people",
}

export const Activity = /* @__PURE__ */ Schema.Struct({ id: Schema.String, at: Schema.String, kind: ActivityKind, text: Schema.String })
export type Activity = typeof Activity.Type

export const Note = /* @__PURE__ */ Schema.Struct({ id: Schema.String, at: Schema.String, author: Schema.String, body: Schema.String })
export type Note = typeof Note.Type

export const CustomerDetail = /* @__PURE__ */ Schema.Struct({
	customer: Customer,
	activity: Schema.Array(Activity),
	notes: Schema.Array(Note),
	plan: BillingPlan,
	invoices: Schema.Array(Invoice),
	card: Schema.NullOr(Schema.Struct({ brand: Schema.String, last4: Schema.String, expires: Schema.String })),
})
export type CustomerDetail = typeof CustomerDetail.Type

/** A failed payment that can be tried again. */
export const FailedPayment = /* @__PURE__ */ Schema.Struct({ id: Schema.String, customer: Schema.String, name: Schema.String, amount: Schema.Number, number: Schema.String })
export type FailedPayment = typeof FailedPayment.Type

export const Day = /* @__PURE__ */ Schema.Struct({ date: Schema.String, mrr: Schema.Number, customers: Schema.Number, newMrr: Schema.Number, churnedMrr: Schema.Number })
export type Day = typeof Day.Type

export const Overview = /* @__PURE__ */ Schema.Struct({
	days: Schema.Array(Day),
	/** the period before, day for day */
	previous: Schema.Array(Day),
	/** monthly churn, as a fraction of MRR */
	churn: Schema.Number,
	churnBefore: Schema.Number,
	/** net revenue retention over the period */
	retention: Schema.Number,
	retentionBefore: Schema.Number,
	failed: Schema.Array(FailedPayment),
})
export type Overview = typeof Overview.Type

/** Revenue kept from the period's first day, day by day: what's there less most of what was added. */
export const retentionTrend = (days: ReadonlyArray<{ readonly mrr: number; readonly newMrr: number }>) => {
	const start = days[0]?.mrr ?? 0
	let added = 0
	return days.map((day) => {
		added += day.newMrr
		return start === 0 ? null : (day.mrr - added * 0.6) / start
	})
}

export const Settings = /* @__PURE__ */ Schema.Struct({
	profile: Schema.Struct({ id: Schema.String, name: Schema.String, title: Schema.String, email: Schema.String, zone: Schema.String }),
	/** `event:channel` keys that are on */
	notify: Schema.Array(Schema.String),
	digest: Schema.String,
	members: Schema.Array(Member),
	invitations: Schema.Array(Schema.Struct({ id: Schema.String, email: Schema.String, role: Schema.String, sent: Schema.String })),
})
export type Settings = typeof Settings.Type

export { Notice }

export const OverviewArgs = /* @__PURE__ */ Schema.Struct({ range: DateRange })

export class DashboardNotFound extends Schema.TaggedError<DashboardNotFound>()("DashboardNotFound", { what: Schema.String }) {}
export class DashboardRefused extends Schema.TaggedError<DashboardRefused>()("DashboardRefused", { reason: Schema.String }) {}

export const CustomersTag = Query.Tag("dashboard/customers")
export const NoticesTag = Query.Tag("dashboard/notices")
export const SettingsTag = Query.Tag("dashboard/settings")

// What settings offer, on either host: where notices go, which events send them, and the roles.
export const channels = [{ id: "app", label: "In the app" }, { id: "email", label: "Email" }]
/** An event that can send a notice; `locked` channels stay on. */
export interface NotifyEvent {
	readonly id: string
	readonly label: string
	readonly description?: string
	readonly locked?: { readonly channels: ReadonlyArray<string>; readonly reason: string }
}
export const groups: ReadonlyArray<{ readonly title: string; readonly events: ReadonlyArray<NotifyEvent> }> = [
	{ title: "Accounts", events: [
		{ id: "payment", label: "A payment fails", description: "Charges that were declined or couldn’t be made." },
		{ id: "risk", label: "An account becomes at risk", description: "Health drops below 50, or the account sets itself to cancel." },
		{ id: "signup", label: "A trial starts" },
	] },
	{ title: "Team", events: [
		{ id: "mention", label: "Someone mentions you", locked: { channels: ["app"], reason: "Mentions always show in the app." } },
	] },
]
export const roles = [
	{ value: "owner", label: "Owner", description: "Everything, including billing and deleting the workspace." },
	{ value: "admin", label: "Admin", description: "Manage members and every account." },
	{ value: "member", label: "Member", description: "Work with accounts and write notes." },
]
export const digestOptions = [{ value: "never", label: "Never" }, { value: "daily", label: "Every morning" }, { value: "weekly", label: "Monday mornings" }]
