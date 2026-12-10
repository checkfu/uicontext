import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { Command, Component, UiSchema } from "effect/ui"
import { Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { formatCount, formatMoney } from "../../../../domain/Format.ts"
import { pushTo } from "../../../../layout/stack.ts"
import { Button } from "../../../../native/Button.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { Combobox } from "../../../../native/Picker.ts"
import { LargeTitle, PageProp, pageScroll } from "../../../../native/LargeTitle.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { TextField } from "../../../../native/TextField.ts"
import { RowSeparator } from "../../../../native/Separator.ts"
import { themed, themeOf, themeSource, pressFeedback } from "../../../../native/Theme.ts"
import { since } from "../../../shared/clock.ts"
import { customerSummary, demandFor, emptyCustomers, requestProblem, requestsOn, tierLabel } from "../../domain/Customers.ts"
import { emptyWorkspace, personName } from "../../domain/Workspace.ts"
import { GetWorkspace } from "../../queries/GetWorkspace.ts"
import { ListCustomers } from "../../queries/Customers.ts"
import { ListIssues } from "../../queries/ListIssues.ts"
import { ReloadIssues } from "../../queries/ReloadIssues.ts"
import { IssueTrackerRoute } from "../../routes.ts"
import { IssuesLive } from "../../services/Issues.ts"
import { AddRequest, RemoveRequest } from "../../writes.ts"
import { AiMenu } from "../AiMenu.ts"

// Customers on a phone, from the same data as the web: the list biggest first, one customer with
// what they asked for, and an issue's requests with a form to log another.

const push = pushTo(IssueTrackerRoute)
const usd = (n: number) => formatMoney(n, "USD", { maximumFractionDigits: 0 })
const requestsWord = (n: number) => formatCount(n, "request")
const noGlyph = { _tag: "Text", text: "" } as const

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	scroll: { flex: 1 },
	content: { gap: t.space.lg, padding: t.space.lg, paddingBottom: t.space.xxl },
	section: { gap: t.space.sm },
	headRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: t.space.md },
	heading: { ...t.type.meta, color: t.color.muted, fontWeight: t.weight.semibold },
	list: { borderRadius: t.corner.card, borderCurve: "continuous", borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel, overflow: "hidden" },
	row: { gap: 2, minHeight: t.density.control + t.space.md, paddingHorizontal: t.space.lg, paddingVertical: t.space.sm },
	pressed: { backgroundColor: t.color.hover },
	line: { flexDirection: "row", alignItems: "baseline", gap: t.space.sm },
	name: { ...t.type.body, color: t.color.fg, fontWeight: t.weight.medium, flexShrink: 1 },
	number: { ...t.type.body, color: t.color.fg, marginStart: "auto", fontVariant: ["tabular-nums"] },
	body: { ...t.type.body, color: t.color.fg },
	meta: { ...t.type.meta, color: t.color.muted },
	empty: { ...t.type.body, color: t.color.muted },
	problem: { ...t.type.body, color: t.color.danger },
	form: { gap: t.space.sm },
	actions: { flexDirection: "row", gap: t.space.sm, justifyContent: "flex-end" },
	title: { ...t.type.pageTitle, color: t.color.fg },
} as const))

// --- an issue's requests ------------------------------------------------------------------------------

const RequestsMessage = UiSchema.TaggedEnum({
	PressedAdd: {},
	PickedCustomer: { customer: Schema.String },
	EditedBody: { body: Schema.String },
	PressedSubmit: {},
	PressedCancel: {},
	Succeeded: {},
	PressedRemove: { id: Schema.String },
	PressedCustomer: { id: Schema.String },
	Failed: { reason: Schema.String },
})

const CustomerRequestsNoDeps = Native.component({
	name: "TrackerCustomerRequests",
	props: Schema.Struct({ issue: Schema.String, now: Schema.String }),
	model: Schema.Struct({ draft: Schema.NullOr(Schema.Struct({ customer: Schema.NullOr(Schema.String), body: Schema.String })), problem: Schema.NullOr(Schema.String), busy: Schema.Boolean }),
	message: RequestsMessage,
	reads: { theme: themeSource },
	queries: { customers: { query: ListCustomers, args: () => ({}) } },
}).make({
	init: () => ({ draft: null, problem: null, busy: false }),
	update: {
		PressedAdd: ($) => $.evolve({ draft: { customer: null, body: "" }, problem: null }),
		PickedCustomer: ($, { customer }) => ($.model.draft === null ? $.model : $.evolve({ draft: { ...$.model.draft, customer: customer === "" ? null : customer }, problem: null })),
		EditedBody: ($, { body }) => ($.model.draft === null ? $.model : $.evolve({ draft: { ...$.model.draft, body }, problem: null })),
		PressedCancel: ($) => ($.model.busy ? $.model : $.evolve({ draft: null, problem: null })),
		PressedSubmit: ($) => {
			const draft = $.model.draft
			if (draft === null || $.model.busy) return $.model
			const problem = requestProblem(draft.customer, draft.body)
			if (problem !== null || draft.customer === null) return $.evolve({ problem })
			return $.evolve({ busy: true }).run(AddRequest.make({ issue: $.props.issue, customer: draft.customer, body: draft.body }).pipe(Command.match({
				onSuccess: () => RequestsMessage.Succeeded(),
				onFailure: ({ reason }) => RequestsMessage.Failed({ reason }),
			})))
		},
		Succeeded: ($) => $.evolve({ busy: false, draft: null, problem: null }),
		PressedRemove: ($, { id }) => $.run(RemoveRequest.make({ id }).pipe(Command.asNoop)),
		PressedCustomer: ($, { id }) => $.run(push(IssueTrackerRoute.Customer({ params: { id } }))),
		Failed: ($, { reason }) => $.evolve({ busy: false, problem: reason }),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		const data = AsyncResult.getOrElse(h.queries.customers, () => emptyCustomers)
		const rows = requestsOn(h.props.issue, data)
		const demand = demandFor(h.props.issue, data)
		const draft = model.draft
		return h.view.style(s.section).children(
			h.view.style(s.headRow).children(
				h.text.style(s.heading).prop("role", "heading").children("Customer requests"),
				draft === null && Button(h, { label: "Add request", size: "sm", emphasis: "ghost", onPress: RequestsMessage.PressedAdd(), testID: "add-request" }),
			),
			demand.customers > 0 && h.text.style(s.meta).children(`${formatCount(demand.customers, "customer")} · ${usd(demand.revenue)} a year`),
			draft !== null && h.view.style(s.form).children(
				Combobox(h, {
					key: "customer",
					props: { name: "Customer", options: data.customers.map((c) => ({ value: c.id, label: c.name, glyph: noGlyph })), selected: draft.customer ?? "", empty: { value: "", label: "Pick a customer", glyph: noGlyph } },
					onEmit: { RequestedChange: ({ value }) => RequestsMessage.PickedCustomer({ customer: value }) },
				}),
				TextField(h, { key: "body", label: "What they asked for", value: draft.body, placeholder: "In their words", multiline: true, onChange: (body) => RequestsMessage.EditedBody({ body }), testID: "request-body" }),
				h.view.style(s.actions).children(
					Button(h, { label: "Cancel", size: "sm", emphasis: "outline", onPress: RequestsMessage.PressedCancel() }),
					Button(h, { label: "Add request", size: "sm", tone: "primary", busy: model.busy, onPress: RequestsMessage.PressedSubmit(), testID: "submit-request" }),
				),
			),
			model.problem !== null && h.text.style(s.problem).prop("role", "alert").children(model.problem),
			rows.length === 0
				? draft === null && h.text.style(s.empty).children("No customer has asked for this yet.")
				: h.view.style(s.list).children(...rows.map(({ request, customer }, i) =>
					h.view.key(request.id).style(s.row).children(
						h.view.style(s.line).children(
							Pressable(h, { onPress: RequestsMessage.PressedCustomer({ id: customer.id }) }).prop("role", "link").prop("testID", `request-customer-${request.id}`)
								.children(h.text.style(s.name).children(customer.name)),
							h.text.style(s.meta).prop("numberOfLines", 1).children(`${tierLabel[customer.tier]} · ${since(request.at, h.props.now)}`),
						),
						h.text.style(s.body).children(request.body),
						h.view.style(s.actions).children(Button(h, { label: "Remove", size: "sm", emphasis: "ghost", onPress: RequestsMessage.PressedRemove({ id: request.id }), testID: `remove-${request.id}` })),
						i < rows.length - 1 && RowSeparator(h, { inset: themeOf(h).space.lg }),
					))),
		)
	},
})

/** Who asked for an issue, as a section of its screen. */
export const CustomerRequests = CustomerRequestsNoDeps.pipe(Component.provide(Layer.mergeAll(ListCustomers.layer, AddRequest.layer, RemoveRequest.layer).pipe(Layer.provide(IssuesLive))))

// --- the customers ------------------------------------------------------------------------------------

const CustomersMessage = UiSchema.TaggedEnum({ PressedCustomer: { id: Schema.String }, PressedIssue: { id: Schema.String }, PressedRetry: {}, PressedThemes: {} })

const CustomersScreenNoDeps = Native.component({
	name: "TrackerCustomers",
	props: Schema.Struct({ page: Schema.optional(PageProp) }),
	model: Schema.Struct({}),
	message: CustomersMessage,
	reads: { theme: themeSource },
	queries: { customers: { query: ListCustomers, args: () => ({}) }, issues: { query: ListIssues, args: () => ({}) }, workspace: { query: GetWorkspace, args: () => ({}) } },
}).make({
	init: () => ({}),
	update: {
		PressedCustomer: ($, { id }) => $.run(push(IssueTrackerRoute.Customer({ params: { id } }))),
		PressedIssue: ($, { id }) => $.run(push(IssueTrackerRoute.Issue({ params: { id } }))),
		PressedRetry: ($) => $.run(ReloadIssues.make()),
		PressedThemes: ($) => $.run(push(IssueTrackerRoute.Themes())),
	},
	view: (h) => {
		const s = styles(themeOf(h))
		const data = AsyncResult.getOrElse(h.queries.customers, () => emptyCustomers)
		const issues = AsyncResult.getOrElse(h.queries.issues, () => [])
		const { states } = AsyncResult.getOrElse(h.queries.workspace, () => emptyWorkspace)
		const customers = [...data.customers].sort((a, b) => b.revenue - a.revenue)
		const page = h.props.page
		const loaded = AsyncResult.all({ customers: h.queries.customers, issues: h.queries.issues })
		// the list carries the title; loading, failure and empty show it still above
		const listed = AsyncResult.isSuccess(loaded) && customers.length > 0
		return h.view.style(s.screen).children(!listed && LargeTitle(h, page), QueryView(h, loaded, {
			label: "Loading customers",
			fill: true,
			retry: CustomersMessage.PressedRetry(),
			isEmpty: () => customers.length === 0,
			empty: () => EmptyState(h, { title: "No customers yet", hint: "Customers come from your backend; requests tie them to issues." }),
			ready: () => h.scroll.style(s.scroll).pipe(pageScroll(h, page)).children(LargeTitle(h, page), h.view.style(s.content).children(Button(h, { label: "Themes: what they ask for", emphasis: "outline", onPress: CustomersMessage.PressedThemes(), testID: "customer-themes" }), h.view.style(s.list).children(...customers.map((c, i) => {
				const summary = customerSummary(c.id, data, issues, states)
				return Pressable(h, { onPress: CustomersMessage.PressedCustomer({ id: c.id }), props: { ...pressFeedback(s.pressed) } })
					.key(c.id).style(s.row).prop("role", "link").prop("testID", `customer-row-${c.id}`)
					.prop("accessibilityLabel", `${c.name}, ${tierLabel[c.tier]}, ${usd(c.revenue)} a year, ${requestsWord(summary.requests.length)}, ${summary.open} open`)
					.children(
						h.view.style(s.line).children(h.text.style(s.name).prop("numberOfLines", 1).children(c.name), h.text.style(s.number).children(usd(c.revenue))),
						h.text.style(s.meta).prop("numberOfLines", 1).children(`${tierLabel[c.tier]} · ${personName(c.owner)} · ${requestsWord(summary.requests.length)}, ${summary.open} open`),
						i < customers.length - 1 && RowSeparator(h, { inset: themeOf(h).space.lg }),
					)
			})))),
		}))
	},
})

export const CustomersScreen = CustomersScreenNoDeps.pipe(Component.provide(Layer.mergeAll(ListCustomers.layer, ListIssues.layer, GetWorkspace.layer).pipe(Layer.provide(IssuesLive))))

const CustomerScreenNoDeps = Native.component({
	name: "TrackerCustomer",
	props: Schema.Struct({ id: Schema.String, now: Schema.String, page: Schema.optional(PageProp) }),
	model: Schema.Struct({}),
	message: CustomersMessage,
	reads: { theme: themeSource },
	queries: { customers: { query: ListCustomers, args: () => ({}) }, issues: { query: ListIssues, args: () => ({}) }, workspace: { query: GetWorkspace, args: () => ({}) } },
}).make({
	init: () => ({}),
	update: {
		PressedCustomer: ($) => $.model,
		PressedIssue: ($, { id }) => $.run(push(IssueTrackerRoute.Issue({ params: { id } }))),
		PressedRetry: ($) => $.run(ReloadIssues.make()),
		PressedThemes: ($) => $.run(push(IssueTrackerRoute.Themes())),
	},
	view: (h) => {
		const s = styles(themeOf(h))
		const data = AsyncResult.getOrElse(h.queries.customers, () => emptyCustomers)
		const issues = AsyncResult.getOrElse(h.queries.issues, () => [])
		const { states } = AsyncResult.getOrElse(h.queries.workspace, () => emptyWorkspace)
		const customer = data.customers.find((c) => c.id === h.props.id)
		return h.view.style(s.screen).children(QueryView(h, AsyncResult.all({ customers: h.queries.customers, issues: h.queries.issues }), {
			label: "Loading the customer",
			fill: true,
			retry: CustomersMessage.PressedRetry(),
			isEmpty: () => customer === undefined,
			empty: () => EmptyState(h, { title: "Customer not found", hint: "They may have been removed." }),
			ready: () => {
				if (customer === undefined) return null
				const summary = customerSummary(customer.id, data, issues, states)
				return h.scroll.style(s.scroll).contentContainerStyle(s.content).pipe(pageScroll(h, h.props.page)).children(
					h.view.style(s.section).children(
						h.text.style(s.title).prop("role", "heading").children(customer.name),
						h.text.style(s.meta).children(`${tierLabel[customer.tier]} · ${usd(customer.revenue)} a year · ${personName(customer.owner)}`),
						h.text.style(s.meta).children(`${formatCount(summary.issues, "issue")} asked for, ${summary.open} still open`),
					),
					AiMenu(h, { key: `ai:${customer.id}`, props: { entity: "customer", ref: customer.id, label: customer.name } }),
					h.text.style(s.heading).prop("role", "heading").children("Requests"),
					summary.requests.length === 0
						? h.text.style(s.empty).children("They haven't asked for anything yet.")
						: h.view.style(s.list).children(...summary.requests.map((r, i) => {
							const issue = issues.find((x) => x.id === r.issue)
							return Pressable(h, { onPress: CustomersMessage.PressedIssue({ id: r.issue }), props: { ...pressFeedback(s.pressed) } })
								.key(r.id).style(s.row).prop("role", "link").prop("testID", `customer-request-${r.id}`)
								.children(
									h.text.style(s.name).prop("numberOfLines", 1).children(`${r.issue} ${issue?.title ?? ""}`),
									h.text.style(s.body).children(r.body),
									h.text.style(s.meta).children(`Logged by ${personName(r.author)} ${since(r.at, h.props.now)}`),
									i < summary.requests.length - 1 && RowSeparator(h, { inset: themeOf(h).space.lg }),
								)
						})),
				)
			},
		}))
	},
})

export const CustomerScreen = CustomerScreenNoDeps.pipe(Component.provide(Layer.mergeAll(ListCustomers.layer, ListIssues.layer, GetWorkspace.layer).pipe(Layer.provide(IssuesLive))))
