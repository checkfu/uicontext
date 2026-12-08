import { Pressable } from "@effect/ui-native/kit/Pressable"
import { VirtualList } from "@effect/ui-native/kit/VirtualList"
import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { formatTime } from "../../../../domain/Time.ts"
import { Badge } from "../../../../native/Badge.ts"
import { Chip } from "../../../../native/Chip.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { LargeTitle, PageProp, pageScroll } from "../../../../native/LargeTitle.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { TextField } from "../../../../native/TextField.ts"
import { RowSeparator } from "../../../../native/Separator.ts"
import { themed, themeOf, themeSource, pressFeedback } from "../../../../native/Theme.ts"
import { fulfillmentStatus, inTab, matchesOrder, orderTabs, paymentStatus } from "../../domain/Orders.ts"
import { count, moneyExact } from "../../domain/Shop.ts"
import type { Order } from "../../domain/Store.ts"
import { ListOrders } from "../../queries/ListOrders.ts"
import { ReloadStore } from "../../queries/ReloadStore.ts"
import { type OrdersRoute, StoreRoute } from "../../routes.ts"

// The merchant's orders on a phone: every order, newest first, narrowed by where it stands and by a
// search over the number, name and email, as the browser's. A tap opens the order to pack it.

type Status = OrdersRoute["search"]["status"]

const AdminOrdersMessage = UiSchema.TaggedEnum({
	TypedSearch: { q: Schema.String },
	PickedTab: { status: Schema.NullOr(Schema.String) },
	PressedOrder: { id: Schema.String },
	PressedRetry: {},
})

const ROW = 76

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	measure: { flex: 1, minHeight: 0, width: "100%", maxWidth: t.density.prose, alignSelf: "center" },
	search: { paddingHorizontal: t.space.md, paddingTop: t.space.md },
	tabs: { flexGrow: 0 },
	tabRow: { gap: t.space.xs, paddingHorizontal: t.space.md, paddingVertical: t.space.sm },
	list: { flex: 1 },
	content: { paddingBottom: t.space.xxl },
	row: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: ROW, paddingHorizontal: t.space.xl, paddingVertical: t.space.md, backgroundColor: t.color.panel },
	rowPressed: { backgroundColor: t.color.hover },
	text: { flex: 1, minWidth: 0, gap: t.space.xxs },
	number: { ...t.type.body, color: t.color.fg, fontWeight: t.weight.semibold, fontVariant: ["tabular-nums"] },
	meta: { ...t.type.meta, color: t.color.muted },
	end: { alignItems: "flex-end", gap: t.space.xs },
	total: { ...t.type.body, color: t.color.fg, fontVariant: ["tabular-nums"] },
	count: { ...t.type.meta, color: t.color.muted, paddingHorizontal: t.space.xl, paddingTop: t.space.md },
} as const))

const placedOn = (iso: string) => formatTime(iso, {}, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })

export const AdminOrdersScreen = Native.component({
	name: "AdminOrdersScreen",
	props: Schema.Struct({ status: Schema.NullOr(Schema.String), page: Schema.optional(PageProp) }),
	model: Schema.Struct({ q: Schema.String, status: Schema.NullOr(Schema.String) }),
	message: AdminOrdersMessage,
	reads: { theme: themeSource },
	queries: { orders: { query: ListOrders, args: () => ({}) } },
}).make({
	init: ($) => ({ q: "", status: $.props.status }),
	update: {
		TypedSearch: ($, { q }) => $.evolve({ q }),
		PickedTab: ($, { status }) => $.evolve({ status }),
		PressedOrder: ($, { id }) => $.run(Router.push(StoreRoute, StoreRoute.AdminOrder({ params: { id } })).pipe(Command.asNoop)),
		PressedRetry: ($) => $.run(ReloadStore.make()),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		const status = (model.status ?? undefined) as Status
		const all = [...AsyncResult.getOrElse(h.queries.orders, () => [] as ReadonlyArray<Order>)].sort((a, b) => b.placedAt.localeCompare(a.placedAt))
		const searched = all.filter((o) => matchesOrder(o, model.q))
		const rows = searched.filter((o) => inTab(o, status))
		const typed = model.q.trim()

		const row = (order: Order, last: boolean) => {
			const f = fulfillmentStatus(order.fulfillment)
			const p = paymentStatus(order.payment)
			const items = count(order.lines.reduce((n, l) => n + l.quantity, 0), "item", "items")
			return Pressable(h, { onPress: AdminOrdersMessage.PressedOrder({ id: order.id }), props: { ...pressFeedback(s.rowPressed) } })
				.key(order.id)
				.style(s.row)
				.prop("role", "button")
				.prop("accessibilityLabel", `${order.number}, ${order.address.name}, ${f.label}, ${p.label}, ${items}, ${moneyExact(order.total)}`)
				.prop("testID", `admin-order-${order.id}`)
				.children(
					h.view.style(s.text).children(
						h.text.style(s.number).children(`${order.number} · ${order.address.name}`),
						h.text.style(s.meta).prop("numberOfLines", 1).children(`${placedOn(order.placedAt)} · ${items} · ${p.label}`),
					),
					h.view.style(s.end).children(
						Badge(h, { label: f.label, tone: f.tone, size: "sm" }),
						h.text.style(s.total).children(moneyExact(order.total)),
					),
					!last && RowSeparator(h),
				)
		}

		const page = h.props.page
		// the title, the search and the tabs head the list and scroll away with it
		const header = h.view.key("header").children(
			LargeTitle(h, page),
			h.view.style(s.search).children(TextField(h, {
				key: "search",
				label: "Search orders",
				size: "sm",
				value: model.q,
				placeholder: "Number, name or email",
				onChange: (q) => AdminOrdersMessage.TypedSearch({ q }),
				returnKey: "search",
				autoCapitalize: "none",
				testID: "orders-search",
			})),
			h.scroll.horizontal().style(s.tabs).contentContainerStyle(s.tabRow).prop("role", "tablist").prop("accessibilityLabel", "Order status").children(
				orderTabs.map((t) => h.view.key(t.label).children(Chip(h, {
					label: AsyncResult.isSuccess(h.queries.orders) ? `${t.label} ${searched.filter((o) => inTab(o, t.id)).length}` : t.label,
					selected: (t.id ?? null) === model.status,
					onPress: AdminOrdersMessage.PickedTab({ status: t.id ?? null }),
					testID: `orders-tab-${t.id ?? "all"}`,
				}))),
			),
		)
		// what shows under the header when there are no rows: loading, or nothing matches
		const none = () => !AsyncResult.isSuccess(h.queries.orders)
			? QueryView(h, h.queries.orders, { label: "Loading orders", fill: true, retry: AdminOrdersMessage.PressedRetry(), ready: () => null })
			: rows.length > 0 ? null : EmptyState(h, typed !== ""
				? { title: `No orders match “${typed}”`, hint: "Check the number or the spelling, or search all orders." }
				: status === "unfulfilled" ? { title: "All caught up", hint: "Every order has shipped." } : { title: "No orders here", hint: "Orders show here as they come in." })
		const shown = AsyncResult.isSuccess(h.queries.orders) ? rows : []
		const counted = shown.length > 0 && h.text.key("count").style(s.count).prop("role", "status").children(count(rows.length, "order", "orders"))

		// one list whether or not anything matches, so the search keeps its focus as the rows change
		return h.view.style(s.screen).children(h.view.style(s.measure).children(
			VirtualList(h, {
				props: { keys: shown.map((o) => o.id), itemSize: ROW },
				view: (v) => v.list(h.scroll.style(s.list).contentContainerStyle(s.content).keyboardShouldPersistTaps("handled").pipe(pageScroll(h, page))).children(
					header,
					none(),
					counted,
					...v.items.map((index) => v.item({ element: row(shown[index]!, index === shown.length - 1), index })),
				),
			}),
		))
	},
})
