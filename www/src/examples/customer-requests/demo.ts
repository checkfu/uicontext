import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { CustomerRequestBook, CustomerRequests, demandFor, requestProblem, requestsOn } from "../../../../src/CustomerRequests.ts"

// a booking app for small shops: who asked for recurring orders, and what they said
const start: CustomerRequestBook = {
	customers: [
		{ id: "rise", name: "Rise & Crumb Bakery", plan: "Shop", revenue: 4_800 },
		{ id: "fern", name: "Fernhill Dental", plan: "Clinic", revenue: 18_000 },
		{ id: "oak", name: "Oakline Physio", plan: "Clinic", revenue: 12_600 },
	],
	requests: [
		{ id: "r1", customer: "rise", record: "recurring", body: "Our cafe customers order the same loaves every Friday. Let them book it once.", author: "Mina", at: "2026-12-02T09:10:00Z" },
		{ id: "r2", customer: "fern", record: "recurring", body: "Patients on a six-month cleaning should get their next slot held.", author: "Tomas", at: "2026-12-05T14:30:00Z" },
	],
}

const Message = UiSchema.TaggedEnum({
	ClickedAdd: {},
	Picked: { customer: Schema.String },
	Edited: { body: Schema.String },
	Submitted: {},
	Canceled: {},
	Removed: { id: Schema.String },
})

const Draft = Schema.Struct({ customer: Schema.NullOr(Schema.String), body: Schema.String })

export const CustomerRequestsDemo = Html.component({
	name: "CustomerRequestsDemo",
	model: Schema.Struct({ book: CustomerRequestBook, draft: Schema.NullOr(Draft), problem: Schema.NullOr(Schema.String), n: Schema.Number }),
	message: Message,
}).make({
	init: () => ({ book: start, draft: null, problem: null, n: 2 }),
	update: {
		ClickedAdd: ($) => $.evolve({ draft: { customer: null, body: "" }, problem: null }),
		Picked: ($, { customer }) => ($.model.draft === null ? $.model : $.evolve({ draft: { ...$.model.draft, customer: customer === "" ? null : customer }, problem: null })),
		Edited: ($, { body }) => ($.model.draft === null ? $.model : $.evolve({ draft: { ...$.model.draft, body }, problem: null })),
		Canceled: ($) => $.evolve({ draft: null, problem: null }),
		Submitted: ($) => {
			const { draft, n } = $.model
			if (draft === null) return $.model
			const problem = requestProblem(draft.customer, draft.body)
			if (problem !== null || draft.customer === null) return $.evolve({ problem })
			const request = { id: `r${n + 1}`, customer: draft.customer, record: "recurring", body: draft.body.trim(), author: "You", at: new Date().toISOString() }
			return $.evolve({ book: (b) => ({ ...b, requests: [...b.requests, request] }), draft: null, problem: null, n: n + 1 })
		},
		Removed: ($, { id }) => $.evolve({ book: (b) => ({ ...b, requests: b.requests.filter((r) => r.id !== id) }) }),
	},
	view: (h, model) =>
		CustomerRequests(h, {
			requests: requestsOn("recurring", model.book).map(({ request, customer }) => ({ id: request.id, customer: customer.name, meta: `${customer.plan} · ${request.author}`, body: request.body })),
			demand: demandFor("recurring", model.book),
			onAdd: Message.ClickedAdd(),
			form: model.draft === null ? null : {
				customers: model.book.customers,
				customer: model.draft.customer,
				body: model.draft.body,
				onCustomerChange: (customer) => Message.Picked({ customer }),
				onEdit: (body) => Message.Edited({ body }),
				onSubmit: Message.Submitted(),
				onCancel: Message.Canceled(),
			},
			onRemove: (id) => Message.Removed({ id }),
			problem: model.problem,
		}),
})

export const example = { title: "Who wants recurring orders", description: "`requestsOn` and `demandFor` read the book; the form checks with `requestProblem` before a request is logged." }
