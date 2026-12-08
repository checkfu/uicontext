import { Command, Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Button } from "../../../Button.ts"
import { formatMoney } from "../../../domain/Format.ts"
import { FormField, Select, Textarea } from "../../../FormControls.ts"
import { liveRegion, sx } from "../../../Sx.ts"
import { color, corner, font, space, stroke, weight } from "../../../tokens.stylex.ts"
import { demandFor, emptyCustomers, requestProblem, requestsOn, tierLabel } from "../domain/Customers.ts"
import { personName } from "../domain/Workspace.ts"
import { ListCustomers } from "../queries/Customers.ts"
import { customerHref } from "../routes.ts"
import { IssuesLive } from "../services/Issues.ts"
import { AddRequest, RemoveRequest } from "../writes.ts"
import { ago } from "./ago.ts"

// Who asked for an issue: each customer's words with who logged them and when, the revenue that
// waits on it, and a form to log another request.
//
//   CustomerRequests(h, { key: `requests:${id}`, props: { issue: id, now } })

export const CustomerRequestsMessage = UiSchema.TaggedEnum({
	ClickedAdd: {},
	PickedCustomer: { customer: Schema.String },
	EditedBody: { body: Schema.String },
	Submitted: {},
	Canceled: {},
	Succeeded: {},
	ClickedRemove: { id: Schema.String },
	Failed: { reason: Schema.String },
})

const styles = stylex.create({
	section: { display: "grid", gap: space.sm },
	head: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.md },
	title: { margin: 0, fontSize: font.sm, fontWeight: weight.semibold },
	demand: { margin: 0, color: color.muted, fontSize: font.sm },
	list: { display: "grid", margin: 0, padding: 0, listStyle: "none", borderRadius: corner.card, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line },
	row: { display: "grid", gap: space.xs, paddingBlock: space.sm, paddingInline: space.md, borderTopWidth: { default: stroke.hairline, ":first-child": 0 }, borderTopStyle: "solid", borderTopColor: color.line },
	who: { display: "flex", alignItems: "baseline", gap: space.sm, minWidth: 0 },
	customer: { color: color.fg, fontWeight: weight.medium, fontSize: font.sm, textDecoration: "none", textDecorationLine: { default: "none", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "underline" } }, textUnderlineOffset: 3 },
	meta: { color: color.muted, fontSize: font.xs, whiteSpace: "nowrap" },
	end: { marginInlineStart: "auto" },
	body: { margin: 0, fontSize: font.sm, color: color.fg, overflowWrap: "anywhere" },
	empty: { margin: 0, color: color.muted, fontSize: font.sm },
	form: { display: "grid", gap: space.sm, padding: space.md, borderRadius: corner.card, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line },
	actions: { display: "flex", justifyContent: "flex-end", gap: space.sm },
	problem: { margin: 0, color: color.danger, fontSize: font.sm },
})

const usd = (n: number) => formatMoney(n, "USD", { maximumFractionDigits: 0 })

export const CustomerRequestsNoDeps = Html.component({
	name: "CustomerRequests",
	props: Schema.Struct({ issue: Schema.String, now: Schema.String }),
	model: Schema.Struct({ draft: Schema.NullOr(Schema.Struct({ customer: Schema.NullOr(Schema.String), body: Schema.String })), problem: Schema.NullOr(Schema.String), busy: Schema.Boolean }),
	message: CustomerRequestsMessage,
	queries: { customers: { query: ListCustomers, args: () => ({}) } },
}).make({
	init: () => ({ draft: null, problem: null, busy: false }),
	update: {
		ClickedAdd: ($) => $.evolve({ draft: { customer: null, body: "" }, problem: null }),
		PickedCustomer: ($, { customer }) => ($.model.draft === null ? $.model : $.evolve({ draft: { ...$.model.draft, customer: customer === "" ? null : customer }, problem: null })),
		EditedBody: ($, { body }) => ($.model.draft === null ? $.model : $.evolve({ draft: { ...$.model.draft, body }, problem: null })),
		Canceled: ($) => ($.model.busy ? $.model : $.evolve({ draft: null, problem: null })),
		Submitted: ($) => {
			const draft = $.model.draft
			if (draft === null || $.model.busy) return $.model
			const problem = requestProblem(draft.customer, draft.body)
			if (problem !== null || draft.customer === null) return $.evolve({ problem })
			return $.evolve({ busy: true }).run(AddRequest.make({ issue: $.props.issue, customer: draft.customer, body: draft.body }).pipe(Command.match({
				onSuccess: () => CustomerRequestsMessage.Succeeded(),
				onFailure: ({ reason }) => CustomerRequestsMessage.Failed({ reason }),
			})))
		},
		Succeeded: ($) => $.evolve({ busy: false, draft: null, problem: null }),
		ClickedRemove: ($, { id }) => $.run(RemoveRequest.make({ id }).pipe(Command.asNoop)),
		Failed: ($, { reason }) => $.evolve({ busy: false, problem: reason }),
	},
	view: (h, model) => {
		const data = AsyncResult.getOrElse(h.queries.customers, () => emptyCustomers)
		const rows = requestsOn(h.props.issue, data)
		const demand = demandFor(h.props.issue, data)
		const headingId = h.id("requests")
		const draft = model.draft
		return h.section.attrs({ "aria-labelledby": headingId, ...sx(styles.section) }).children(
			h.div.attrs(sx(styles.head)).children(
				h.h2.attrs({ id: headingId, ...sx(styles.title) }).children("Customer requests"),
				draft === null && Button(h, { size: "sm", emphasis: "ghost" }).attr("type", "button").on("click", CustomerRequestsMessage.ClickedAdd()).children("Add request"),
			),
			demand.customers > 0 && h.p.attrs(sx(styles.demand)).children(`${demand.customers} ${demand.customers === 1 ? "customer" : "customers"} · ${usd(demand.revenue)} a year`),
			draft !== null && h.form.attrs({ "aria-label": "New customer request", novalidate: "", ...sx(styles.form) })
				.on("submit", CustomerRequestsMessage.Submitted(), { preventDefault: true })
				.on("keydown", ({ key }) => (key === "Escape" ? CustomerRequestsMessage.Canceled() : undefined))
				.children(
					FormField(h, { id: h.id("request-customer"), label: "Customer" }, (attrs) => Select(h).attrs({ ...attrs, autofocus: "" }).value(draft.customer ?? "")
						.on("change", ({ value }) => CustomerRequestsMessage.PickedCustomer({ customer: value }))
						.children(h.option.attrs({ value: "" }).children("Pick a customer"), ...data.customers.map((c) => h.option.key(c.id).attrs({ value: c.id }).children(`${c.name} · ${tierLabel[c.tier]}`)))),
					FormField(h, { id: h.id("request-body"), label: "What they asked for" }, (attrs) => Textarea(h).attrs({ ...attrs, rows: "3", maxlength: "2000", placeholder: "In their words" })
						.value(draft.body).on("input", ({ value }) => CustomerRequestsMessage.EditedBody({ body: value }))),
					h.div.attrs(sx(styles.actions)).children(
						Button(h, { size: "sm" }).attr("type", "button").on("click", CustomerRequestsMessage.Canceled()).children("Cancel"),
						Button(h, { size: "sm", tone: "primary" }).attrs({ type: "submit", "aria-busy": model.busy ? "true" : undefined }).children(model.busy ? "Adding…" : "Add request"),
					),
				),
			h.p.attrs({ role: "alert", ...sx(liveRegion.quiet, styles.problem) }).children(model.problem),
			rows.length === 0
				? draft === null && h.p.attrs(sx(styles.empty)).children("No customer has asked for this yet.")
				: h.ul.attrs({ "aria-labelledby": headingId, ...sx(styles.list) }).children(...rows.map(({ request, customer }) =>
					h.li.key(request.id).attrs(sx(styles.row)).children(
						h.div.attrs(sx(styles.who)).children(
							h.a.attrs({ href: customerHref(customer.id), ...sx(styles.customer) }).children(customer.name),
							h.span.attrs(sx(styles.meta)).children(`${tierLabel[customer.tier]} · ${personName(request.author)} · ${ago(request.at, h.props.now)}`),
							h.span.attrs(sx(styles.end)).children(Button(h, { size: "sm", emphasis: "ghost" }).attrs({ type: "button", "aria-label": `Remove ${customer.name}'s request` })
								.on("click", CustomerRequestsMessage.ClickedRemove({ id: request.id })).children("Remove")),
						),
						h.p.attrs({ dir: "auto", ...sx(styles.body) }).children(request.body),
					))),
		)
	},
})

export const CustomerRequests = CustomerRequestsNoDeps.pipe(Component.provide(Layer.mergeAll(ListCustomers.layer, AddRequest.layer, RemoveRequest.layer).pipe(Layer.provide(IssuesLive))))
