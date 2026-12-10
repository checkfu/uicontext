import * as Native from "@effect/ui-native/Native"
import { UiSchema } from "effect/ui"
import { Locator, Play, Scene } from "effect/ui/testing"
import { Effect, Schema } from "effect"
import { describe, it } from "vitest"
import type { CustomerRequestsOptions as WebCustomerRequestsOptions } from "../../src/CustomerRequests.ts"
import type { DraftListOptions as WebDraftListOptions } from "../../src/DraftList.ts"
import { CustomerRequestBook, demandFor, requestProblem, requestsOn } from "../../src/domain/CustomerRequests.ts"
import { CustomerRequests, type CustomerRequestsOptions } from "../../src/native/CustomerRequests.ts"
import type { DraftListOptions } from "../../src/native/DraftList.ts"
import { themeSource } from "../../src/native/Theme.ts"
import { type Accepts, parity, role, run } from "./native.ts"

// Customer requests on a phone: who asked and what they pay, a form that checks before it adds, and
// a request taken back.

// a phone has no heading levels
parity<Accepts<CustomerRequestsOptions<never>, Omit<WebCustomerRequestsOptions<never>, "headingLevel">>>(true)
// a phone's list shows nothing in its place when it's empty; the screen says so
parity<Accepts<DraftListOptions<never>, Omit<WebDraftListOptions<never>, "empty">>>(true)

const start: CustomerRequestBook = {
	customers: [
		{ id: "rise", name: "Rise & Crumb", plan: "Shop", revenue: 4_800 },
		{ id: "fern", name: "Fernhill Dental", plan: "Clinic", revenue: 18_000 },
		{ id: "oak", name: "Oakline Physio", plan: "Clinic", revenue: 12_600 },
	],
	requests: [
		{ id: "r1", customer: "rise", record: "recurring", body: "Book Fridays once", author: "Mina", at: "2026-12-01T09:00:00Z" },
		{ id: "r2", customer: "fern", record: "recurring", body: "Hold the next cleaning", author: "Tomas", at: "2026-12-03T09:00:00Z" },
	],
}

const Message = UiSchema.TaggedEnum({ Add: {}, Pick: { customer: Schema.String }, Edit: { body: Schema.String }, Submit: {}, Cancel: {}, Remove: { id: Schema.String } })

const Harness = Native.component({
	name: "CustomerRequestsHarness",
	props: Schema.Struct({}),
	model: Schema.Struct({ book: CustomerRequestBook, draft: Schema.NullOr(Schema.Struct({ customer: Schema.NullOr(Schema.String), body: Schema.String })), problem: Schema.NullOr(Schema.String) }),
	message: Message,
	reads: { theme: themeSource },
}).make({
	init: () => ({ book: start, draft: null, problem: null }),
	update: {
		Add: ($) => $.evolve({ draft: { customer: null, body: "" } }),
		Pick: ($, { customer }) => ($.model.draft === null ? $.model : $.evolve({ draft: { ...$.model.draft, customer } })),
		Edit: ($, { body }) => ($.model.draft === null ? $.model : $.evolve({ draft: { ...$.model.draft, body } })),
		Cancel: ($) => $.evolve({ draft: null, problem: null }),
		Submit: ($) => {
			const draft = $.model.draft
			if (draft === null) return $.model
			const problem = requestProblem(draft.customer, draft.body)
			if (problem !== null || draft.customer === null) return $.evolve({ problem })
			const request = { id: "r3", customer: draft.customer, record: "recurring", body: draft.body, author: "You", at: "2026-12-09T09:00:00Z" }
			return $.evolve({ book: (b) => ({ ...b, requests: [...b.requests, request] }), draft: null, problem: null })
		},
		Remove: ($, { id }) => $.evolve({ book: (b) => ({ ...b, requests: b.requests.filter((r) => r.id !== id) }) }),
	},
	view: (h, model) => CustomerRequests(h, {
		requests: requestsOn("recurring", model.book).map(({ request, customer }) => ({ id: request.id, customer: customer.name, meta: customer.plan, body: request.body })),
		demand: demandFor("recurring", model.book),
		onAdd: Message.Add(),
		form: model.draft === null ? null : {
			customers: model.book.customers,
			customer: model.draft.customer,
			body: model.draft.body,
			onCustomerChange: (customer) => Message.Pick({ customer }),
			onEdit: (body) => Message.Edit({ body }),
			onSubmit: Message.Submit(),
			onCancel: Message.Cancel(),
		},
		onRemove: (id) => Message.Remove({ id }),
		problem: model.problem,
	}),
})

const press = { x: 0, y: 0 }

describe("native customer requests", () => {
	it("says who asked and what they pay, newest first", () => {
		const s = Scene.start(Harness, {})
		s.expect(Locator.text("2 customers · $22,800 a year")).toExist()
		s.expect(Locator.text("Hold the next cleaning")).toExist()
		s.expect(role("button", { name: "Remove Fernhill Dental’s request" })).toExist()
	})

	it("checks a request before it adds it, then counts the new customer", () =>
		run(Effect.gen(function* () {
			const play = yield* Play.make(Harness, {})
			yield* play.fire(Locator.testId("add-request"), "press", press)
			yield* play.fire(Locator.testId("submit-request"), "press", press)
			yield* play.expect(Locator.text("Pick the customer who asked.")).toExist()
			yield* play.fire(Locator.testId("request-body"), "input", { value: "Text the day before" })
			yield* play.fire(role("button", { name: /^Customer/u }), "press", press)
			yield* play.fire(role("radio", { name: "Oakline Physio · Clinic" }), "press", press)
			yield* play.fire(Locator.testId("submit-request"), "press", press)
			yield* play.expect(Locator.text("3 customers · $35,400 a year")).toExist()
			yield* play.expect(Locator.testId("submit-request")).toBeAbsent()
		})))

	it("takes a request back", () => {
		const s = Scene.start(Harness, {})
		s.fire(Locator.testId("remove-r2"), "press", press)
		s.expect(Locator.text("1 customer · $4,800 a year")).toExist()
	})
})
