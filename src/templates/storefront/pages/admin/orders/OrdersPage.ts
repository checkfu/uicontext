import { Command, Component, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Input } from "../../../../../FormControls.ts"
import { QueryView } from "../../../../../QueryView.ts"
import { EmptyState } from "../../../../../States.ts"
import { SkeletonList } from "../../../../../Skeleton.ts"
import { Pagination } from "../../../../../Pagination.ts"
import { sx } from "../../../../../Sx.ts"
import { color, corner, density, font, motion, space, stroke, weight } from "../../../../../tokens.stylex.ts"
import { frame, PageBar } from "../../../../../AppFrame.ts"
import { fulfillmentStatus, moment, paymentStatus, Pill } from "../../../components/Account.ts"
import { admin } from "../../../components/admin.ts"
import { count, moneyExact } from "../../../domain/Shop.ts"
import type { Order } from "../../../domain/Store.ts"
import { ListOrders } from "../../../queries/ListOrders.ts"
import { ReloadStore } from "../../../queries/ReloadStore.ts"
import { adminOrderHref, type OrdersRoute, SIDEBAR, StoreRoute } from "../../../routes.ts"
import { StoreLive } from "../../../services/Store.ts"
import { formatNumber } from "../../../../../domain/Format.ts"
import { localeOf, localeSource } from "../../../../../Locale.ts"

// `/admin/orders`: every order, newest first, in tabs by where it stands (unfulfilled first in the
// sidebar, since that's the day's work). Search finds an order by number, name or email. The tab,
// the search and the page live in the URL.

const PAGE = 20

const tabs = [
	{ id: undefined, label: "All" },
	{ id: "unfulfilled", label: "Unfulfilled" },
	{ id: "fulfilled", label: "Fulfilled" },
	{ id: "in_transit", label: "In transit" },
	{ id: "delivered", label: "Delivered" },
	{ id: "refunded", label: "Refunded" },
	{ id: "canceled", label: "Canceled" },
] as const

type Status = OrdersRoute["search"]["status"]

export const inTab = (order: Order, status: Status) =>
	status === undefined ? true : status === "refunded" ? order.payment === "refunded" || order.payment === "partially_refunded" : order.fulfillment === status

export const matches = (order: Order, q: string) => {
	const words = q.toLowerCase().split(/\s+/u).filter(Boolean)
	const text = `${order.number} ${order.address.name} ${order.email}`.toLowerCase()
	return words.every((w) => text.includes(w))
}

export const OrdersPageMessage = UiSchema.TaggedEnum({
	UpdatedSearch: { q: Schema.String },
	PickedPage: { page: Schema.Number },
	ClickedRetry: {},
})

const styles = stylex.create({
	tabs: { display: "flex", gap: space.xs, overflowX: "auto", scrollbarWidth: "none", borderBlockEndWidth: stroke.hairline, borderBlockEndStyle: "solid", borderBlockEndColor: color.line },
	tab: {
		display: "inline-flex", alignItems: "center", gap: space.sm, blockSize: `calc(${density.control} + 8px)`, paddingInline: space.md, whiteSpace: "nowrap", textDecoration: "none", fontSize: font.sm, fontWeight: weight.medium,
		color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } }, borderRadius: `calc(${corner.control} - 2px)`, outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` }, outlineOffset: -2,
		transitionProperty: "color", transitionDuration: motion.fast,
	},
	tabOn: { color: color.fg, boxShadow: `inset 0 -2px 0 ${color.fg}` },
	tabCount: { color: color.faint, fontSize: font.xs, fontVariantNumeric: "tabular-nums" },
	number: { fontWeight: weight.semibold },
	customer: { display: "grid", minInlineSize: 0 },
	email: { color: color.muted, fontSize: font.xs, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxInlineSize: "24ch" },
	hideNarrow: { display: { default: "table-cell", "@container (max-width: 760px)": "none" } },
	foot: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: space.md, flexWrap: "wrap" },
	loading: { display: "grid", gap: space.sm },
})

export const OrdersPageNoDeps = Html.component({
	name: "OrdersPage",
	props: Schema.Struct({ route: StoreRoute.cases.Orders, now: Schema.String }),
	model: Schema.Struct({}),
	message: OrdersPageMessage,
	reads: { locale: localeSource },
	queries: { orders: { query: ListOrders, args: () => ({}) } },
}).make({
	init: () => ({}),
	update: {
		UpdatedSearch: ($, { q }) => $.run(Router.patchSearch(StoreRoute, $.props.route, { q: q === "" ? undefined : q, page: undefined }).pipe(Command.asNoop)),
		PickedPage: ($, { page }) => $.run(Router.patchSearch(StoreRoute, $.props.route, { page }, { history: "push", scroll: true }).pipe(Command.asNoop)),
		ClickedRetry: ($) => $.run(ReloadStore.make()),
	},
	view: (h) => {
		const { status, q, page } = h.props.route.search
		const all = AsyncResult.getOrElse(h.queries.orders, () => [] as ReadonlyArray<Order>)
		const searched = all.filter((o) => matches(o, q ?? ""))
		const rows = searched.filter((o) => inTab(o, status))
		const pages = Math.max(1, Math.ceil(rows.length / PAGE))
		const at = Math.min(page, pages)
		const shown = rows.slice((at - 1) * PAGE, at * PAGE)
		const loading = !AsyncResult.isSuccess(h.queries.orders)
		const tabHref = (id: Status) => StoreRoute.print(StoreRoute.Orders({ search: { page: 1, ...(id === undefined ? {} : { status: id }), ...(q === undefined ? {} : { q }) } }))
		return h.div.attrs(sx(frame.page)).children(
			PageBar(h, { sidebarId: SIDEBAR,
				trail: [{ label: "Orders" }],
				actions: Input(h, { style: admin.search }).attrs({ type: "search", "aria-label": "Search orders", placeholder: "Number, name or email", autocomplete: "off" })
					.value(q ?? "").on("input", ({ value }) => OrdersPageMessage.UpdatedSearch({ q: value })),
			}),
			h.div.attrs(sx(frame.scroll)).children(h.div.attrs(sx(admin.body)).children(
				h.nav.attrs({ "aria-label": "Order status", ...sx(styles.tabs) }).children(tabs.map((t) => {
					const n = searched.filter((o) => inTab(o, t.id)).length
					return h.a.key(t.label).attrs({ href: tabHref(t.id), "aria-current": t.id === status ? "page" : undefined, ...sx(styles.tab, t.id === status && styles.tabOn) })
						.children(t.label, !loading && h.span.attrs(sx(styles.tabCount)).children(formatNumber(n, localeOf(h, undefined) ?? "en-US")))
				})),
				QueryView(h, h.queries.orders, {
					label: "Loading orders",
					fill: true,
					loading: () => h.div.attrs(sx(styles.loading)).children(SkeletonList(h, { label: "Loading orders", shape: "text", count: 10 })),
					isEmpty: () => rows.length === 0,
					empty: () => h.div.attrs(sx(admin.empty)).children(EmptyState(h, {
						headingLevel: 2,
						title: q !== undefined && q !== "" ? "No orders match" : status === "unfulfilled" ? "All caught up" : "No orders here",
						hint: q !== undefined && q !== "" ? "Check the number or the spelling, or search all orders." : status === "unfulfilled" ? "Every order has shipped." : "Orders show here as they come in.",
						...(q !== undefined && q !== "" ? { actions: [h.a.attrs({ href: StoreRoute.print(StoreRoute.Orders({ search: { page: 1 } })) }).children("Clear search")] } : {}),
					})),
					copy: { Unreachable: "Couldn’t load orders." },
					retry: OrdersPageMessage.ClickedRetry(),
					ready: () => h.div.attrs(sx(admin.tableWrap)).children(h.table.attrs({ "aria-label": "Orders", ...sx(admin.table) }).children(
								h.thead.children(h.tr.children(
									h.th.attrs({ scope: "col", ...sx(admin.th) }).children("Order"),
									h.th.attrs({ scope: "col", ...sx(admin.th, styles.hideNarrow) }).children("Date"),
									h.th.attrs({ scope: "col", ...sx(admin.th) }).children("Customer"),
									h.th.attrs({ scope: "col", ...sx(admin.th, admin.end) }).children("Total"),
									h.th.attrs({ scope: "col", ...sx(admin.th, styles.hideNarrow) }).children("Payment"),
									h.th.attrs({ scope: "col", ...sx(admin.th) }).children("Fulfillment"),
									h.th.attrs({ scope: "col", ...sx(admin.th, admin.end, styles.hideNarrow) }).children("Items"),
								)),
								h.tbody.children(shown.map((o) => {
									const f = fulfillmentStatus(o.fulfillment)
									const p = paymentStatus(o.payment)
									return h.tr.key(o.id).attrs(sx(admin.row, admin.relative)).children(
										h.td.attrs(sx(admin.td)).children(h.a.attrs({ href: adminOrderHref(o.id), ...sx(admin.rowLink, styles.number) }).children(o.number)),
										h.td.attrs(sx(admin.td, admin.nowrap, styles.hideNarrow)).children(moment(o.placedAt, localeOf(h, undefined) ?? "en-US")),
										h.td.attrs(sx(admin.td)).children(h.span.attrs(sx(styles.customer)).children(h.span.attrs(sx(admin.truncate)).children(o.address.name), h.span.attrs(sx(styles.email)).children(o.email))),
										h.td.attrs(sx(admin.td, admin.end, admin.nowrap)).children(moneyExact(o.total, localeOf(h, undefined) ?? "en-US")),
										h.td.attrs(sx(admin.td, styles.hideNarrow)).children(Pill(h, p.label, p.tone)),
										h.td.attrs(sx(admin.td)).children(Pill(h, f.label, f.tone)),
										h.td.attrs(sx(admin.td, admin.end, styles.hideNarrow)).children(String(o.lines.reduce((n, l) => n + l.quantity, 0))),
									)
								})),
							)),
				}),
				!loading && rows.length > PAGE && h.div.attrs(sx(styles.foot)).children(
					Pagination(h, { page: at, pageSize: PAGE, total: rows.length, noun: ["order", "orders"], onPage: (next) => OrdersPageMessage.PickedPage({ page: next }) }),
				),
				!loading && rows.length > 0 && rows.length <= PAGE && h.p.attrs(sx(admin.muted)).children(count(rows.length, "order", "orders", localeOf(h, undefined) ?? "en-US")),
			)),
		)
	},
})

export const OrdersPage = OrdersPageNoDeps.pipe(Component.provide(ListOrders.layer.pipe(Layer.provide(StoreLive))))
