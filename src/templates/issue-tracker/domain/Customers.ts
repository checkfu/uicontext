import { Query } from "effect/ui"
import { Schema } from "effect"
import type { Item } from "../../../domain/Record.ts"
import type { WorkflowState } from "../../../domain/Workflow.ts"
import { isClosed } from "./Workspace.ts"

// The customers the team builds for, and what each asked for: a request ties a customer's words to
// an issue, so an issue shows who wants it and how much revenue waits on it, and a customer shows
// everything they asked for and where it stands.

export const CustomersTag = Query.Tag("issue-tracker/customers")

export const CustomerTier = /* @__PURE__ */ Schema.Literals(["enterprise", "growth", "starter"])
export type CustomerTier = typeof CustomerTier.Type
export const tierLabel: Record<CustomerTier, string> = { enterprise: "Enterprise", growth: "Growth", starter: "Starter" }

export const Customer = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	name: Schema.String,
	/** "halden.com" */
	domain: Schema.String,
	tier: CustomerTier,
	/** what they pay a year, in dollars */
	revenue: Schema.Number,
	/** who on the team looks after them, a person id */
	owner: Schema.String,
})
export type Customer = typeof Customer.Type

export const CustomerRequest = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	customer: Schema.String,
	issue: Schema.String,
	/** what they said, in their words */
	body: Schema.String,
	/** who logged it, a person id */
	author: Schema.String,
	at: Schema.String,
})
export type CustomerRequest = typeof CustomerRequest.Type

export const Customers = /* @__PURE__ */ Schema.Struct({ customers: Schema.Array(Customer), requests: Schema.Array(CustomerRequest) })
export type Customers = typeof Customers.Type

export const emptyCustomers: Customers = { customers: [], requests: [] }

const newestFirst = (a: CustomerRequest, b: CustomerRequest) => b.at.localeCompare(a.at)

/** An issue's requests, newest first, each with its customer. */
export const requestsOn = (issue: string, data: Customers) =>
	data.requests.filter((r) => r.issue === issue).sort(newestFirst).flatMap((r) => {
		const customer = data.customers.find((c) => c.id === r.customer)
		return customer === undefined ? [] : [{ request: r, customer }]
	})

/** How many customers want an issue and what they pay together: each customer counts once. */
export const demandFor = (issue: string, data: Customers) => {
	const who = [...new Set(data.requests.filter((r) => r.issue === issue).map((r) => r.customer))]
	const revenue = who.reduce((n, id) => n + (data.customers.find((c) => c.id === id)?.revenue ?? 0), 0)
	return { customers: who.length, revenue }
}

/** A customer's requests, newest first, and how many of their issues are still open. */
export const customerSummary = (customer: string, data: Customers, issues: ReadonlyArray<Item>, states: ReadonlyArray<WorkflowState>) => {
	const requests = data.requests.filter((r) => r.customer === customer).sort(newestFirst)
	const wanted = [...new Set(requests.map((r) => r.issue))]
	const open = wanted.filter((id) => {
		const issue = issues.find((i) => i.id === id)
		return issue === undefined || !isClosed(states, issue)
	})
	return { requests, issues: wanted.length, open: open.length }
}

/** Why a request can't be logged; null when it can. */
export const requestProblem = (customer: string | null, body: string): string | null =>
	customer === null ? "Pick the customer who asked." : body.trim() === "" ? "Write what they asked for." : body.length > 2000 ? "Keep it under 2,000 characters." : null
