import { Command, Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import * as Agent from "../../../../agent/Agent.ts"
import { Billing } from "../../../../blocks/saas/Billing.ts"
import { accepted, Outcome, pending, refused } from "../../../../domain/Outcome.ts"
import { Select } from "../../../../FormControls.ts"
import { QueryView } from "../../../../QueryView.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { EmptyState } from "../../../../States.ts"
import { sx } from "../../../../Sx.ts"
import { showToast, ToastProvider } from "../../../../Toast.ts"
import { color, font, space, weight } from "../../../../tokens.stylex.ts"
import { frame } from "../../../../AppFrame.ts"
import { type Customer, CustomersTag } from "../../domain/Dashboard.ts"
import { GetCustomer } from "../../queries/GetCustomer.ts"
import { ListCustomers } from "../../queries/ListCustomers.ts"
import { ReloadDashboard } from "../../queries/ReloadDashboard.ts"
import { Dashboard, DashboardLive } from "../../services/Dashboard.ts"
import { localeOf, localeSource } from "../../../../Locale.ts"

// `/billing`, the Billing tab: an account's plan, usage, card and invoices, as they see it on their
// own billing page. It follows the account picked in the side panel, or pick one here. Cancelling and
// keeping the plan go through the service; the rest happens in the account's own settings.

const BillingPageMessage = UiSchema.TaggedEnum({
	PickedAccount: { id: Schema.String },
	RequestedCancelBilling: {},
	RequestedResumeBilling: {},
	RequestedElsewhere: { what: Schema.String },
	SucceededSetCancelled: { request: Schema.String, cancelled: Schema.Boolean },
	FailedSetCancelled: { request: Schema.String, reason: Schema.String },
	ClickedRetry: {},
})

/** Sets an account to cancel at the period's end, or keeps it. */
export class SetCancelled extends Command.Service<SetCancelled>()("dashboard/SetCancelled", {
	args: { request: Schema.String, customer: Schema.String, cancelled: Schema.Boolean },
	success: BillingPageMessage,
	mode: "queue",
	invalidates: () => [CustomersTag],
}) {
	static readonly layer = this.toLayer(Dashboard.useSync((dashboard) => ({ request, customer, cancelled }) =>
		dashboard.setCancelled(customer, cancelled).pipe(Effect.match({
			onSuccess: () => BillingPageMessage.SucceededSetCancelled({ request, cancelled }),
			onFailure: (error) => BillingPageMessage.FailedSetCancelled({ request, reason: error.reason }),
		}))))
}

const BillingModel = Schema.Struct({ account: Schema.NullOr(Schema.String), outcome: Schema.NullOr(Outcome) })
type BillingModel = typeof BillingModel.Type

const BillingAgent = Agent.contract({
	component: "BillingPage",
	message: BillingPageMessage,
	id: () => "dashboard-billing",
	label: () => "Billing",
	snapshot: { schema: Schema.Struct({ account: Schema.NullOr(Schema.String) }), from: (model: BillingModel) => ({ account: model.account }) },
	actions: {
		PickedAccount: { description: "Show an account's billing, by id" },
		RequestedCancelBilling: { description: "Set the shown account to cancel at the end of its period" },
		RequestedResumeBilling: { description: "Keep the shown account's plan instead of cancelling" },
	},
})

const styles = stylex.create({
	body: { display: "grid", gap: space.lg, alignContent: "start", width: "100%", maxWidth: 880, marginInline: "auto", boxSizing: "border-box", paddingBlock: space.xl,
		paddingInline: { default: space.xl, "@container (max-width: 639px)": space.lg } },
	picker: { display: "grid", gap: space.xs, maxWidth: 360 },
	label: { fontSize: font.sm, fontWeight: weight.medium, color: color.muted },
})

const shownAccount = (model: BillingModel, selected: string | null, list: ReadonlyArray<Customer>) =>
	model.account ?? selected ?? list.find((c) => c.status === "past_due")?.id ?? list[0]?.id ?? null

export const BillingPageNoDeps = Html.component({
	name: "BillingPage",
	props: Schema.Struct({ selected: Schema.NullOr(Schema.String) }),
	model: BillingModel,
	message: BillingPageMessage,
	queries: {
		customers: { query: ListCustomers, args: () => ({}) },
		detail: {
			query: GetCustomer,
			args: ({ model, props, queries }) => {
				const id = shownAccount(model, props.selected, AsyncResult.getOrElse(queries.customers, () => []))
				return id === null ? undefined : { id }
			},
		},
	},
	reads: { locale: localeSource, toast: { owner: ToastProvider, optional: true } },
	restore: (model) => ({ ...model, outcome: null }),
}).make({
	init: () => ({ account: null, outcome: null }),
	subscriptions: ($) => [BillingAgent($)],
	update: {
		PickedAccount: ($, { id }) => $.evolve({ account: id, outcome: null }),
		RequestedCancelBilling: ($) => {
			const id = shownAccount($.model, $.props.selected, AsyncResult.getOrElse($.queries.customers, () => []))
			return id === null ? $.model : $.evolve({ outcome: pending("cancel") }).run(SetCancelled.make({ request: "cancel", customer: id, cancelled: true }))
		},
		RequestedResumeBilling: ($) => {
			const id = shownAccount($.model, $.props.selected, AsyncResult.getOrElse($.queries.customers, () => []))
			return id === null ? $.model : $.evolve({ outcome: pending("resume") }).run(SetCancelled.make({ request: "resume", customer: id, cancelled: false }))
		},
		RequestedElsewhere: ($, { what }) => $.send(ToastProvider, showToast({ id: `elsewhere:${what}`, title: `${what} happens in the account’s own settings`, description: "Send them a link from the account’s notes." })),
		SucceededSetCancelled: ($, { request, cancelled }) => $.evolve({ outcome: accepted(request) })
			.send(ToastProvider, showToast({ id: request, title: cancelled ? "Set to cancel at the period’s end" : "Plan kept", variant: "success" })),
		FailedSetCancelled: ($, { request, reason }) => $.evolve({ outcome: refused(request, reason) }),
		ClickedRetry: ($) => $.run(ReloadDashboard.make()),
	},
	view: (h, model) => {
		const list = AsyncResult.getOrElse(h.queries.customers, () => [] as ReadonlyArray<Customer>)
		const id = shownAccount(model, h.props.selected, list)
		const detail = h.queries.detail
		return h.div.attrs(sx(frame.page)).children(
			h.div.attrs(sx(frame.scroll)).children(h.div.attrs(sx(styles.body)).children(
				h.label.attrs(sx(styles.picker)).children(
					h.span.attrs(sx(styles.label)).children("Account"),
					Select(h, {}).on("change", ({ value }) => BillingPageMessage.PickedAccount({ id: value })).children(
						list.map((c) => h.option.key(c.id).attrs({ value: c.id, selected: c.id === id ? "" : undefined }).children(c.name)),
					),
				),
				// no account to show once the list is in: say so, rather than wait for a detail never asked for
				id === null && AsyncResult.isSuccess(h.queries.customers)
					? EmptyState(h, { headingLevel: 2, title: "No accounts yet", hint: "Billing shows here once you have an account." })
					: QueryView(h, AsyncResult.all({ customers: h.queries.customers, detail }), {
						label: "Loading billing",
						fill: true,
						loading: () => SkeletonList(h, { label: "Loading billing", shape: "block" }),
						copy: { Unreachable: "Couldn’t load billing.", DashboardNotFound: "That account isn’t there anymore." },
						retry: BillingPageMessage.ClickedRetry(),
						ready: ({ detail: account }) => Billing(h, {
							key: `billing:${account.customer.id}`,
							props: {
								currency: "USD", plan: account.plan, card: account.card, billingEmail: account.customer.contact.email, invoices: account.invoices,
								usage: [{ id: "seats", label: "Seats", used: account.customer.seatsUsed, limit: account.customer.seats, unit: "seats" }],
								...(account.customer.trialEnds === undefined ? {} : { firstInvoice: account.plan.renews }),
								outcome: model.outcome, locale: localeOf(h, undefined) ?? "en-US",
							},
							onEmit: {
								RequestedChangePlan: () => BillingPageMessage.RequestedElsewhere({ what: "Changing plans" }),
								RequestedCancel: () => BillingPageMessage.RequestedCancelBilling(),
								RequestedResume: () => BillingPageMessage.RequestedResumeBilling(),
								RequestedUpdateCard: () => BillingPageMessage.RequestedElsewhere({ what: "Updating the card" }),
								RequestedEditEmail: () => BillingPageMessage.RequestedElsewhere({ what: "Changing the billing email" }),
							},
						}),
					}),
			)),
		)
	},
})

export const BillingPage = BillingPageNoDeps.pipe(Component.provide(Layer.mergeAll(ListCustomers.layer, GetCustomer.layer, SetCancelled.layer).pipe(Layer.provide(DashboardLive))))
