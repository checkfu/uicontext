import { UiSchema } from "effect/ui"
import type { Html } from "effect/ui/html"
import { Schema } from "effect"
import { type CustomerRequestBook, CustomerRequests, demandFor, rankByDemand, requestsOn } from "../../../../src/CustomerRequests.ts"

const Message = UiSchema.TaggedEnum({ Removed: { id: Schema.String } })

// on a record's page: who asked for it, newest first, with what they pay together
export const Requests = (h: Html.H<typeof Message.Type>, record: string, book: CustomerRequestBook) =>
	CustomerRequests(h, {
		requests: requestsOn(record, book).map(({ request, customer }) => ({ id: request.id, customer: customer.name, href: `/customers/${customer.id}`, meta: customer.plan, body: request.body })),
		demand: demandFor(record, book),
		onRemove: (id) => Message.Removed({ id }),
	})

// group requests by theme and rank the themes by the customers behind them
export const ranked = (themes: ReadonlyArray<{ readonly name: string; readonly requests: ReadonlyArray<string> }>, book: CustomerRequestBook) =>
	rankByDemand(themes, book).map(({ group, demand }) => `${group.name}: ${demand.customers} customers`)
