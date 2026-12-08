import * as Native from "@effect/ui-native/Native"
import { Command, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { only } from "../../../../Emit.ts"
import { accepted, Outcome, pending, refused } from "../../../../domain/Outcome.ts"
import { Billing } from "../../../../native/Billing.ts"
import { Button } from "../../../../native/Button.ts"
import { Callout } from "../../../../native/Callout.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { Icon } from "../../../../native/Icon.ts"
import { drawsLargeTitle, LargeTitle, PageProp, pageScroll } from "../../../../native/LargeTitle.ts"
import { Picker } from "../../../../native/Picker.ts"
import { Skeleton } from "../../../../native/Skeleton.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { showToast, ToastProvider } from "../../../../native/Toast.ts"
import type { Customer } from "../../domain/Dashboard.ts"
import { GetCustomer } from "../../queries/GetCustomer.ts"
import { ListCustomers } from "../../queries/ListCustomers.ts"
import { ReloadDashboard } from "../../queries/ReloadDashboard.ts"
import { SetCancelled } from "../../writes.ts"

// An account's billing on a phone, as they see it: pick the account, then its plan, seats, card and
// invoices. Cancelling and keeping the plan go through the service; plans, cards and the billing
// email change in the account's own settings, so a phone doesn't offer them.

const BillingMessage = UiSchema.TaggedEnum({
	PickedAccount: { id: Schema.String },
	Requested: { request: Schema.String, cancelled: Schema.Boolean },
	Settled: { request: Schema.String, cancelled: Schema.Boolean },
	Refused: { request: Schema.String, reason: Schema.String },
	PressedRetry: {},
})

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	scroll: { flex: 1 },
	content: { paddingBottom: t.space.xxl },
	column: { padding: t.space.lg, gap: t.space.lg, paddingBottom: 0, width: "100%", maxWidth: t.density.prose, alignSelf: "center" },
	// the large title sits right under the bar, with no padding over it
	under: { paddingTop: 0 },
	loading: { gap: t.space.lg },
	// the account to show, as a row that opens the list
	account: { flexDirection: "row", alignItems: "center", gap: t.space.sm, paddingStart: t.space.lg, paddingEnd: t.space.md, borderRadius: t.corner.card, borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel },
	accountLabel: { ...t.type.body, color: t.color.muted },
	accountPick: { flex: 1, minWidth: 0, alignItems: "flex-end" },
} as const))

/** The account shown: the one picked, else one whose payment failed, else the first. */
const shownAccount = (picked: string | null, list: ReadonlyArray<Customer>) =>
	picked ?? list.find((c) => c.status === "past_due")?.id ?? list[0]?.id ?? null

export const BillingScreen = Native.component({
	name: "DashboardBilling",
	props: Schema.Struct({ page: Schema.optional(PageProp) }),
	model: Schema.Struct({ account: Schema.NullOr(Schema.String), outcome: Schema.NullOr(Outcome) }),
	message: BillingMessage,
	reads: { theme: themeSource },
	queries: {
		customers: { query: ListCustomers, args: () => ({}) },
		detail: {
			query: GetCustomer,
			args: ({ model, queries }) => {
				const id = shownAccount(model.account, AsyncResult.getOrElse(queries.customers, () => []))
				return id === null ? undefined : { id }
			},
		},
	},
}).make({
	init: () => ({ account: null, outcome: null }),
	update: {
		PickedAccount: ($, { id }) => $.evolve({ account: id, outcome: null }),
		Requested: ($, { request, cancelled }) => {
			const id = shownAccount($.model.account, AsyncResult.getOrElse($.queries.customers, () => []))
			// the account stays put once it changes: it may no longer be the one shown by default
			return id === null ? $.model : $.evolve({ account: id, outcome: pending(request) }).run(SetCancelled.make({ customer: id, cancelled }).pipe(Command.match({
				onSuccess: () => BillingMessage.Settled({ request, cancelled }),
				onFailure: (error) => BillingMessage.Refused({ request, reason: error.reason }),
			})))
		},
		Settled: ($, { request, cancelled }) => $.evolve({ outcome: accepted(request) })
			.send(ToastProvider, showToast({ id: request, title: cancelled ? "Set to cancel at the period’s end" : "Plan kept", variant: "success" })),
		Refused: ($, { request, reason }) => $.evolve({ outcome: refused(request, reason) }),
		PressedRetry: ($) => $.run(ReloadDashboard.make()),
	},
	view: (h, model) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const list = AsyncResult.getOrElse(h.queries.customers, () => [] as ReadonlyArray<Customer>)
		const id = shownAccount(model.account, list)
		const detail = h.queries.detail
		const titled = h.props.page
		const page = (body: Native.NoTextInput<typeof BillingMessage.Type, unknown>) =>
			h.view.style(s.screen).children(h.scroll.style(s.scroll).contentContainerStyle(s.content).prop("testID", "billing").pipe(pageScroll(h, titled)).children(
				LargeTitle(h, titled),
				h.view.key("column").style(drawsLargeTitle(h, titled) ? { ...s.column, ...s.under } : s.column).children(
					list.length > 0 && h.view.key("account").style(s.account).children(
						h.text.style(s.accountLabel).children("Account"),
						h.view.style(s.accountPick).children(Picker(h, {
							key: "account",
							props: { name: "Account", options: list.map((c) => ({ value: c.id, label: c.name, glyph: { _tag: "Text" as const, text: "" } })), selected: id, empty: { value: "", label: "Pick an account", glyph: { _tag: "Text", text: "" } } },
							onEmit: { RequestedChange: ({ value }) => (value === null || value === "" ? undefined : BillingMessage.PickedAccount({ id: value })) },
						})),
						h.view.prop("importantForAccessibility", "no-hide-descendants").children(Icon(h, "chevronDown", { size: 16, color: theme.color.muted })),
					),
					body,
				),
			))
		if (AsyncResult.isFailure(h.queries.customers) || AsyncResult.isFailure(detail)) {
			return page(Callout(h, { tone: "danger", title: "Couldn't load billing." }, Button(h, { label: "Try again", onPress: BillingMessage.PressedRetry() })))
		}
		if (AsyncResult.isSuccess(h.queries.customers) && id === null) {
			return page(EmptyState(h, { title: "No accounts yet", hint: "Billing shows here once you have an account." }))
		}
		if (!AsyncResult.isSuccess(detail)) {
			return page(h.view.style(s.loading).prop("role", "progressbar").prop("accessibilityLabel", "Loading billing").children(
				...[0, 1, 2].map((i) => h.view.key(`s${i}`).children(Skeleton(h, { shape: "rect", height: i === 0 ? 140 : 96 }))),
			))
		}
		const account = detail.value
		return page(Billing(h, {
			key: `billing:${account.customer.id}`,
			props: {
				headingLevel: 2,
				currency: "USD", plan: account.plan, card: account.card, billingEmail: account.customer.contact.email, invoices: account.invoices,
				usage: [{ id: "seats", label: "Seats", used: account.customer.seatsUsed, limit: account.customer.seats, unit: "seats" }],
				...(account.customer.trialEnds === undefined ? {} : { firstInvoice: account.plan.renews }),
				outcome: model.outcome,
				can: [],
			},
			onEmit: only({
				RequestedCancel: () => BillingMessage.Requested({ request: "cancel", cancelled: true }),
				RequestedResume: () => BillingMessage.Requested({ request: "resume", cancelled: false }),
			}),
		}))
	},
})
