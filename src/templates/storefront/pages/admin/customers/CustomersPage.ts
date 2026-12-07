import { Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Input, Select } from "../../../../../FormControls.ts"
import { QueryView } from "../../../../../QueryView.ts"
import { EmptyState } from "../../../../../States.ts"
import { SkeletonList } from "../../../../../Skeleton.ts"
import { Sheet } from "../../../../../Sheet.ts"
import { sx } from "../../../../../Sx.ts"
import { color, corner, font, space, stroke, weight } from "../../../../../tokens.stylex.ts"
import { since } from "../../../../shared/clock.ts"
import { frame, PageBar } from "../../../../../AppFrame.ts"
import { day, fulfillmentStatus, Pill } from "../../../components/Account.ts"
import { admin } from "../../../components/admin.ts"
import { count, countryName, moneyExact } from "../../../domain/Shop.ts"
import type { Customer, Order } from "../../../domain/Store.ts"
import { ListCustomers } from "../../../queries/ListCustomers.ts"
import { ListOrders } from "../../../queries/ListOrders.ts"
import { ReloadStore } from "../../../queries/ReloadStore.ts"
import { adminOrderHref, SIDEBAR } from "../../../routes.ts"
import { StoreLive } from "../../../services/Store.ts"
import { formatNumber } from "../../../../../domain/Format.ts"
import { localeOf, localeSource } from "../../../../../Locale.ts"

// `/admin/customers`: everyone who has bought or signed up, with what they've spent and when they
// last ordered. Search by name, email or city; sort by spend, orders or the newest order. A row opens
// the customer beside the list with their orders.

export const CustomersPageMessage = UiSchema.TaggedEnum({
	UpdatedSearch: { q: Schema.String },
	PickedSort: { sort: Schema.String },
	ClickedCustomer: { id: Schema.String },
	RequestedCloseCustomer: {},
	ClickedRetry: {},
})

const sorts = [["spent", "Most spent"], ["orders", "Most orders"], ["recent", "Ordered recently"], ["name", "Name"]] as const

const styles = stylex.create({
	tools: { display: "flex", flexWrap: "wrap", gap: space.sm, alignItems: "center", justifyContent: "space-between" },
	sort: { inlineSize: "auto", blockSize: 32, minBlockSize: 32, paddingBlock: 0, fontSize: { default: font.sm, "@media (pointer: coarse)": "1rem" } },
	nameButton: {
		display: "grid", textAlign: "start", minInlineSize: 0, padding: 0, borderWidth: 0, backgroundColor: "transparent", color: color.fg, fontFamily: "inherit", fontSize: "inherit", cursor: "pointer",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` }, borderRadius: `calc(${corner.control} - 2px)`,
		"::after": { content: '""', position: "absolute", inset: 0 },
	},
	name: { fontWeight: weight.medium, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxInlineSize: "26ch" },
	email: { color: color.muted, fontSize: font.xs, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxInlineSize: "30ch" },
	hideNarrow: { display: { default: "table-cell", "@container (max-width: 760px)": "none" } },
	sheet: { display: "grid", gap: space.xl },
	facts: { display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: space.md, margin: 0 },
	fact: { display: "grid", gap: 2, padding: space.md, borderRadius: corner.control, backgroundColor: color.raised },
	factLabel: { color: color.muted, fontSize: font.xs },
	factValue: { margin: 0, fontWeight: weight.semibold, fontVariantNumeric: "tabular-nums", overflowWrap: "anywhere" },
	orders: { listStyle: "none", margin: 0, padding: 0, display: "grid" },
	order: { position: "relative", display: "flex", justifyContent: "space-between", alignItems: "center", gap: space.md, paddingBlock: space.md, borderBlockEndWidth: stroke.hairline, borderBlockEndStyle: "solid", borderBlockEndColor: color.line, fontSize: font.sm },
	subtitle: { margin: 0, fontSize: font.sm, fontWeight: weight.semibold },
})

const sorted = (customers: ReadonlyArray<Customer>, sort: string) => [...customers].sort((a, b) =>
	sort === "orders" ? b.orders - a.orders || b.spent - a.spent
	: sort === "recent" ? (b.lastOrder ?? "").localeCompare(a.lastOrder ?? "")
	: sort === "name" ? a.name.localeCompare(b.name)
	: b.spent - a.spent)

export const CustomersPageNoDeps = Html.component({
	name: "CustomersPage",
	props: Schema.Struct({ now: Schema.String }),
	model: Schema.Struct({ q: Schema.String, sort: Schema.String, open: Schema.NullOr(Schema.String) }),
	message: CustomersPageMessage,
	reads: { locale: localeSource },
	queries: { customers: { query: ListCustomers, args: () => ({}) }, orders: { query: ListOrders, args: () => ({}) } },
	restore: (model) => ({ ...model, open: null }),
}).make({
	init: () => ({ q: "", sort: "spent", open: null }),
	update: {
		UpdatedSearch: ($, { q }) => $.evolve({ q }),
		PickedSort: ($, { sort }) => $.evolve({ sort }),
		ClickedCustomer: ($, { id }) => $.evolve({ open: id }),
		RequestedCloseCustomer: ($) => $.evolve({ open: null }),
		ClickedRetry: ($) => $.run(ReloadStore.make()),
	},
	view: (h, model) => {
		const all = AsyncResult.getOrElse(h.queries.customers, () => [] as ReadonlyArray<Customer>)
		const words = model.q.toLowerCase().split(/\s+/u).filter(Boolean)
		const rows = sorted(all.filter((c) => words.every((w) => `${c.name} ${c.email} ${c.city}`.toLowerCase().includes(w))), model.sort)
		const open = all.find((c) => c.id === model.open)
		const theirs = open === undefined ? [] : AsyncResult.getOrElse(h.queries.orders, () => [] as ReadonlyArray<Order>).filter((o) => o.customer === open.id)
		const loading = !AsyncResult.isSuccess(h.queries.customers)
		return h.div.attrs(sx(frame.page)).children(
			PageBar(h, { sidebarId: SIDEBAR, trail: [{ label: "Customers" }] }),
			h.div.attrs(sx(frame.scroll)).children(h.div.attrs(sx(admin.body)).children(
				h.div.attrs(sx(styles.tools)).children(
					Input(h, { style: admin.search }).attrs({ type: "search", "aria-label": "Search customers", placeholder: "Name, email or city", autocomplete: "off" }).value(model.q).on("input", ({ value }) => CustomersPageMessage.UpdatedSearch({ q: value })),
					Select(h, { style: styles.sort }).attrs({ "aria-label": "Sort customers" }).value(model.sort).on("change", ({ value }) => CustomersPageMessage.PickedSort({ sort: value }))
						.children(sorts.map(([value, label]) => h.option.key(value).attrs({ value }).children(label))),
				),
				QueryView(h, h.queries.customers, {
					label: "Loading customers",
					fill: true,
					loading: () => SkeletonList(h, { label: "Loading customers", shape: "text", count: 10 }),
					isEmpty: () => rows.length === 0,
					empty: () => h.div.attrs(sx(admin.empty)).children(EmptyState(h, { headingLevel: 2, title: all.length === 0 ? "No customers yet" : "No customers match", hint: all.length === 0 ? "People show here after their first order." : "Check the spelling, or search by email." })),
					copy: { Unreachable: "Couldn’t load customers." },
					retry: CustomersPageMessage.ClickedRetry(),
					ready: () => h.div.attrs(sx(admin.tableWrap)).children(h.table.attrs({ "aria-label": "Customers", ...sx(admin.table) }).children(
								h.thead.children(h.tr.children(
									h.th.attrs({ scope: "col", ...sx(admin.th) }).children("Customer"),
									h.th.attrs({ scope: "col", ...sx(admin.th, styles.hideNarrow) }).children("Location"),
									h.th.attrs({ scope: "col", ...sx(admin.th, admin.end) }).children("Orders"),
									h.th.attrs({ scope: "col", ...sx(admin.th, admin.end) }).children("Spent"),
									h.th.attrs({ scope: "col", ...sx(admin.th, styles.hideNarrow) }).children("Last order"),
									h.th.attrs({ scope: "col", ...sx(admin.th, styles.hideNarrow) }).children("Email updates"),
								)),
								h.tbody.children(rows.map((c) => h.tr.key(c.id).attrs(sx(admin.row, admin.relative)).children(
									h.td.attrs(sx(admin.td)).children(h.button.attrs({ type: "button", "aria-haspopup": "dialog", ...sx(styles.nameButton) }).on("click", CustomersPageMessage.ClickedCustomer({ id: c.id }))
										.children(h.span.attrs(sx(styles.name)).children(c.name), h.span.attrs(sx(styles.email)).children(c.email))),
									h.td.attrs(sx(admin.td, styles.hideNarrow)).children(`${c.city}, ${countryName(c.country)}`),
									h.td.attrs(sx(admin.td, admin.end)).children(formatNumber(c.orders, localeOf(h, undefined) ?? "en-US")),
									h.td.attrs(sx(admin.td, admin.end, admin.nowrap)).children(moneyExact(c.spent, localeOf(h, undefined) ?? "en-US")),
									h.td.attrs(sx(admin.td, admin.nowrap, styles.hideNarrow)).children(c.lastOrder === null ? "—" : since(c.lastOrder, h.props.now, localeOf(h, undefined) ?? "en-US")),
									h.td.attrs(sx(admin.td, styles.hideNarrow)).children(c.marketing ? Pill(h, "Subscribed", "success") : Pill(h, "Not subscribed", "neutral")),
								))),
							)),
				}),
				!loading && rows.length > 0 && h.p.attrs(sx(admin.muted)).children(count(rows.length, "customer", "customers", localeOf(h, undefined) ?? "en-US")),
			)),
			Sheet(h, {
				key: "customer", open: open !== undefined, title: open?.name ?? "Customer", ...(open === undefined ? {} : { description: open.email }), onOpenChange: () => CustomersPageMessage.RequestedCloseCustomer(),
				children: open === undefined ? [] : [h.div.attrs(sx(styles.sheet)).children(
					h.dl.attrs(sx(styles.facts)).children(
						Fact(h, "Spent", moneyExact(open.spent, localeOf(h, undefined) ?? "en-US")), Fact(h, "Orders", String(open.orders)),
						Fact(h, "Customer since", day(open.joined, localeOf(h, undefined) ?? "en-US")), Fact(h, "Location", `${open.city}, ${countryName(open.country)}`),
					),
					h.h3.attrs(sx(styles.subtitle)).children("Orders"),
					theirs.length === 0 ? h.p.attrs(sx(admin.muted)).children("No orders yet.") : h.ul.attrs(sx(styles.orders)).children(theirs.map((o) => {
						const f = fulfillmentStatus(o.fulfillment)
						return h.li.key(o.id).attrs(sx(styles.order)).children(
							h.a.attrs({ href: adminOrderHref(o.id), ...sx(admin.rowLink) }).children(o.number),
							h.span.attrs(sx(admin.muted)).children(day(o.placedAt, localeOf(h, undefined) ?? "en-US")),
							Pill(h, f.label, f.tone),
							h.span.attrs(sx(admin.nowrap)).children(moneyExact(o.total, localeOf(h, undefined) ?? "en-US")),
						)
					})),
				)],
			}),
		)
	},
})

const Fact = <M>(h: Html.H<M>, label: string, value: string) =>
	h.div.key(label).attrs(sx(styles.fact)).children(h.dt.attrs(sx(styles.factLabel)).children(label), h.dd.attrs(sx(styles.factValue)).children(value))

export const CustomersPage = CustomersPageNoDeps.pipe(Component.provide(Layer.mergeAll(ListCustomers.layer, ListOrders.layer).pipe(Layer.provide(StoreLive))))
