import { Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import * as Agent from "../../../../agent/Agent.ts"
import { View } from "../../../../domain/Record.ts"
import type { Item, Property } from "../../../../domain/Record.ts"
import { Input } from "../../../../FormControls.ts"
import { QueryView } from "../../../../QueryView.ts"
import { DataGrid } from "../../../../DataGrid.ts"
import { SegmentedControl } from "../../../../SegmentedControl.ts"
import { sx } from "../../../../Sx.ts"
import { space } from "../../../../tokens.stylex.ts"
import { frame } from "../../../../AppFrame.ts"
import { count } from "../../components/format.ts"
import { atRisk, type Customer, statusLabel } from "../../domain/Dashboard.ts"
import { ListCustomers } from "../../queries/ListCustomers.ts"
import { ReloadDashboard } from "../../queries/ReloadDashboard.ts"
import { customerHref } from "../../routes.ts"
import { DashboardLive } from "../../services/Dashboard.ts"
import { only } from "../../../../Emit.ts"
import { localeOf, localeSource } from "../../../../Locale.ts"

// `/customers`, the Customers tab: every account in a data grid, sorted by any column, searched,
// and narrowed to the ones at risk or on a trial. Enter or a row's open button shows the account in
// the side panel; its name is a link that opens it in a tab of its own.

export const CustomersPageEvents = UiSchema.TaggedEnum({
	RequestedSelect: { id: Schema.String },
})

const Show = Schema.Literals(["all", "risk", "trial"])

const CustomersPageMessage = UiSchema.TaggedEnum({
	UpdatedSearch: { query: Schema.String },
	PickedShow: { show: Schema.String },
	RequestedViewTable: { view: View },
	RequestedOpenTable: { item: Schema.String },
	ClickedRetry: {},
})

const CustomersModel = Schema.Struct({ query: Schema.String, show: Show, view: Schema.NullOr(View) })
type CustomersModel = typeof CustomersModel.Type

const CustomersAgent = Agent.contract({
	component: "CustomersPage",
	message: CustomersPageMessage,
	id: () => "dashboard-customers",
	label: () => "Customers",
	snapshot: { schema: Schema.Struct({ query: Schema.String, show: Show }), from: (model: CustomersModel) => ({ query: model.query, show: model.show }) },
	actions: {
		UpdatedSearch: { description: "Search accounts by name, domain or contact" },
		PickedShow: { description: "Show all accounts, the ones at risk (risk) or trials (trial)" },
		RequestedOpenTable: { description: "Show an account in the side panel, by id" },
	},
})

const tone = { Starter: "gray", Growth: "blue", Enterprise: "purple" } as const
const statusTone = { active: "green", trial: "blue", past_due: "red", cancelling: "orange" } as const
const usd = { style: "currency", currency: "USD", decimals: 0 } as const
const synced = "Synced from billing"

export const customerFields: ReadonlyArray<Property> = [
	{ key: "plan", label: "Plan", kind: "select", readOnly: synced, options: (["Starter", "Growth", "Enterprise"] as const).map((p) => ({ value: p, label: p, tone: tone[p] })) },
	{ key: "status", label: "Status", kind: "select", readOnly: synced, options: (["active", "trial", "past_due", "cancelling"] as const).map((s) => ({ value: s, label: statusLabel[s], tone: statusTone[s] })) },
	{ key: "mrr", label: "MRR", kind: "number", format: usd, readOnly: synced },
	{ key: "seats", label: "Seats", kind: "number", format: { style: "integer" }, readOnly: synced },
	{ key: "health", label: "Health", kind: "number", format: { style: "integer" }, readOnly: "Computed from usage, support and payments" },
	{ key: "owner", label: "Owner", kind: "text", readOnly: synced },
	{ key: "country", label: "Country", kind: "text", readOnly: synced },
	{ key: "lastActive", label: "Last active", kind: "date", readOnly: "From sign-ins" },
	{ key: "signedUp", label: "Customer since", kind: "date", readOnly: synced },
]

export const customerItem = (c: Customer): Item => ({
	id: c.id, title: c.name, href: customerHref(c.id), attention: atRisk(c),
	values: { plan: c.plan, status: c.status, mrr: c.mrr, seats: c.seats, health: c.health, owner: c.owner, country: c.country, lastActive: c.lastActive, signedUp: c.signedUp },
})

const matches = (c: Customer, query: string) => {
	const q = query.trim().toLowerCase()
	return q === "" || c.name.toLowerCase().includes(q) || c.domain.includes(q) || c.contact.name.toLowerCase().includes(q) || c.contact.email.includes(q)
}

const styles = stylex.create({
	tools: { display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: space.md, paddingBlock: space.md,
		paddingInline: { default: space.xl, "@container (max-width: 640px)": space.lg } },
	search: { width: "min(100%, 16rem)" },
	grid: { display: "flex", flexDirection: "column", flexGrow: 1, minHeight: 0 },
})

export const CustomersPageNoDeps = Html.component({
	name: "CustomersPage",
	props: Schema.Struct({ selected: Schema.NullOr(Schema.String) }),
	model: CustomersModel,
	message: CustomersPageMessage,
	events: CustomersPageEvents,
	reads: { locale: localeSource },
	queries: { customers: { query: ListCustomers, args: () => ({}) } },
}).make({
	init: () => ({ query: "", show: "all", view: null }),
	subscriptions: ($) => [CustomersAgent($)],
	update: {
		UpdatedSearch: ($, { query }) => $.evolve({ query }),
		PickedShow: ($, { show }) => $.evolve({ show: Schema.is(Show)(show) ? show : "all" }),
		RequestedViewTable: ($, { view }) => $.evolve({ view }),
		RequestedOpenTable: ($, { item }) => $.emit(CustomersPageEvents.RequestedSelect({ id: item })),
		ClickedRetry: ($) => $.run(ReloadDashboard.make()),
	},
	view: (h, model) => {
		const locale = localeOf(h, undefined) ?? "en-US"
		const result = h.queries.customers
		const all = AsyncResult.getOrElse(result, () => [] as ReadonlyArray<Customer>)
		const shown = all.filter((c) => matches(c, model.query) && (model.show === "all" || (model.show === "risk" ? atRisk(c) : c.status === "trial")))
		const table = () => DataGrid(h, {
			props: {
				label: "Accounts", agentId: "dashboard-customers-table", records: shown.map(customerItem), fields: customerFields,
				view: model.view ?? { sort: [{ key: "mrr", direction: "desc" }] },
				title: { label: "Account", width: 240 }, openable: true, resizable: true, hideable: true, selectable: false, density: "comfortable",
				loading: !AsyncResult.isSuccess(result), locale: localeOf(h, undefined) ?? "en-US",
				empty: model.query !== "" ? { title: "No accounts match", hint: "Try a name, a domain or a contact’s email." } : { title: "No accounts here", hint: "Show all accounts instead." },
				notice: model.query === "" && model.show === "all" ? null : `${count(shown.length, "account", "accounts", locale)} shown`,
			},
			onEmit: only({
				RequestedOpen: ({ item }) => CustomersPageMessage.RequestedOpenTable({ item }),
				RequestedView: ({ view }) => CustomersPageMessage.RequestedViewTable({ view }),
			}),
		})
		return h.div.attrs(sx(frame.page)).children(
			h.div.attrs(sx(styles.tools)).children(
				Input(h, { style: [frame.control, styles.search] }).attrs({ type: "search", "aria-label": "Search accounts", placeholder: "Search accounts…" })
					.value(model.query).on("input", ({ value }) => CustomersPageMessage.UpdatedSearch({ query: value })),
				SegmentedControl(h, { label: "Show", size: "sm", value: model.show,
					options: [{ value: "all", label: `All ${all.length}` }, { value: "risk", label: `At risk ${all.filter(atRisk).length}` }, { value: "trial", label: `Trials ${all.filter((c) => c.status === "trial").length}` }],
					onChange: (show) => CustomersPageMessage.PickedShow({ show }) }),
			),
			h.div.attrs(sx(styles.grid)).children(QueryView(h, result, {
				label: "Loading accounts",
				fill: true,
				loading: () => table(),
				copy: { Unreachable: "Couldn’t load accounts." },
				retry: CustomersPageMessage.ClickedRetry(),
				ready: () => table(),
			})),
		)
	},
})

export const CustomersPage = CustomersPageNoDeps.pipe(Component.provide(ListCustomers.layer.pipe(Layer.provide(DashboardLive))))
