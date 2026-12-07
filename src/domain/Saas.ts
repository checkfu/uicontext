import { Schema } from "effect"

// The records the SaaS blocks show, with no host: a plan and its invoices, API keys, and the
// notification center's notices. Billing.ts, ApiKeys.ts and NotificationCenter.ts draw them in a
// browser; an app's domain and a phone's screens import them from here. Each is marked pure, so a
// block that imports one record doesn't ship the others.

export const ApiAccess = /* @__PURE__ */ Schema.Literals(["read", "write", "admin"])
export type ApiAccess = typeof ApiAccess.Type

export const ApiKey = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	name: Schema.String,
	/** the key's first characters: "tw_live_3f9a" */
	prefix: Schema.String,
	access: ApiAccess,
	/** formatted by the app: "Created Mar 3 by Ada" */
	created: Schema.String,
	/** "Used 2 hours ago", or "Never used" */
	lastUsed: Schema.String,
	/** "Expires in 12 days", "Expired Nov 2" */
	expires: Schema.optional(Schema.String),
	expired: Schema.optional(Schema.Boolean),
})
export type ApiKey = typeof ApiKey.Type

export const BillingPlan = /* @__PURE__ */ Schema.Struct({
	name: Schema.String,
	/** what the period costs in total */
	amount: Schema.Number,
	period: Schema.Literals(["monthly", "yearly"]),
	seats: Schema.Number,
	/** the next renewal, formatted by the app: "January 14, 2027" */
	renews: Schema.String,
	/** set when the plan ends at the period's end instead of renewing */
	cancelsOn: Schema.optional(Schema.String),
	status: Schema.Literals(["active", "trialing", "past_due"]),
})
export type BillingPlan = typeof BillingPlan.Type

export const BillingUsage = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	label: Schema.String,
	used: Schema.Number,
	limit: Schema.NullOr(Schema.Number),
	unit: Schema.String,
	period: Schema.optional(Schema.String),
	resets: Schema.optional(Schema.String),
	atLimit: Schema.optional(Schema.String),
})

export const Invoice = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	/** "INV-2026-0142" */
	number: Schema.String,
	/** formatted by the app: "Dec 14, 2026" */
	date: Schema.String,
	/** "Pro plan, 12 seats, yearly" */
	description: Schema.String,
	amount: Schema.Number,
	status: Schema.Literals(["paid", "due", "failed", "refunded"]),
	/** the PDF */
	href: Schema.String,
})
export type Invoice = typeof Invoice.Type

/** One row of the notification center: who did what to what, and when. */
export const Notice = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	actor: Schema.Struct({ id: Schema.String, name: Schema.String }),
	/** what they did, after their name: "commented on" */
	action: Schema.String,
	/** what they did it to: "Spring campaign brief" */
	target: Schema.String,
	/** a quote from a comment or mention */
	excerpt: Schema.optional(Schema.String),
	at: Schema.String,
	read: Schema.Boolean,
	mention: Schema.optional(Schema.Boolean),
	href: Schema.String,
})
export type Notice = typeof Notice.Type
