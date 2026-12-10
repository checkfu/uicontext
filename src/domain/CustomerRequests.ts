import { Schema } from "effect"

// Customer requests: who asked for a record and what they said. A request ties a customer's words to
// any record by id (an issue, a feature, a doc), so a record shows who wants it and how much revenue
// waits on it, and a customer shows everything they asked for. Requests can also be grouped (by
// theme, by area) and the groups ranked by the demand behind them. The rules are here; an app keeps
// the book and its backend stores it.

export const Customer = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	name: Schema.String,
	/** their plan's name, "" for none: "Clinic plan" */
	plan: Schema.String,
	/** what they pay a year */
	revenue: Schema.Number,
})
export type Customer = typeof Customer.Type

export const CustomerRequest = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	customer: Schema.String,
	/** the record it asks for, by id */
	record: Schema.String,
	/** what they said, in their words */
	body: Schema.String,
	/** who logged it */
	author: Schema.String,
	/** when, ISO */
	at: Schema.String,
})
export type CustomerRequest = typeof CustomerRequest.Type

export const CustomerRequestBook = /* @__PURE__ */ Schema.Struct({ customers: Schema.Array(Customer), requests: Schema.Array(CustomerRequest) })
export type CustomerRequestBook = typeof CustomerRequestBook.Type

export const emptyRequestBook: CustomerRequestBook = { customers: [], requests: [] }

/** The longest request a person can log. */
export const requestLimit = 2000

const newestFirst = (a: CustomerRequest, b: CustomerRequest) => b.at.localeCompare(a.at)

/** A record's requests, newest first, each with its customer. */
export const requestsOn = (record: string, book: CustomerRequestBook): ReadonlyArray<{ readonly request: CustomerRequest; readonly customer: Customer }> =>
	book.requests.filter((r) => r.record === record).sort(newestFirst).flatMap((request) => {
		const customer = book.customers.find((c) => c.id === request.customer)
		return customer === undefined ? [] : [{ request, customer }]
	})

/** How many customers stand behind some requests and what they pay together: each customer counts once. */
export const demandOf = (requests: ReadonlyArray<CustomerRequest>, book: CustomerRequestBook) => {
	const who = [...new Set(requests.map((r) => r.customer))].flatMap((id) => book.customers.filter((c) => c.id === id))
	return { requests: requests.length, customers: who.length, revenue: who.reduce((n, c) => n + c.revenue, 0) }
}

/** The demand behind one record. */
export const demandFor = (record: string, book: CustomerRequestBook) => demandOf(book.requests.filter((r) => r.record === record), book)

/** A customer's requests, newest first, and the records they asked for, each once. */
export const requestsBy = (customer: string, book: CustomerRequestBook) => {
	const requests = book.requests.filter((r) => r.customer === customer).sort(newestFirst)
	return { requests, records: [...new Set(requests.map((r) => r.record))] }
}

/**
 * Groups of requests (themes, areas) by the demand behind them: most customers first, then most
 * revenue, then most requests, then by name.
 */
export const rankByDemand = <G extends { readonly name: string; readonly requests: ReadonlyArray<string> }>(groups: ReadonlyArray<G>, book: CustomerRequestBook) =>
	groups.map((group) => ({ group, demand: demandOf(book.requests.filter((r) => group.requests.includes(r.id)), book) }))
		.sort((a, b) => b.demand.customers - a.demand.customers || b.demand.revenue - a.demand.revenue || b.demand.requests - a.demand.requests || a.group.name.localeCompare(b.group.name))

/** Why a request can't be logged: no customer picked, no words, or too many. */
export type RequestProblem = "noCustomer" | "noBody" | "tooLong"

/** What stops a request being logged; null when it can be. */
export const requestProblem = (customer: string | null, body: string): RequestProblem | null =>
	customer === null || customer === "" ? "noCustomer" : body.trim() === "" ? "noBody" : body.length > requestLimit ? "tooLong" : null

/** A request as a view shows it: the app writes each row from `requestsOn`. */
export interface RequestRow {
	readonly id: string
	/** the customer's name */
	readonly customer: string
	/** their page, so the name opens it */
	readonly href?: string | undefined
	/** a short line after the name: the plan, who logged it, when */
	readonly meta?: string | undefined
	/** what they said, in their words */
	readonly body: string
}
