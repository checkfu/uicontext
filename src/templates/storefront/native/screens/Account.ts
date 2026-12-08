import { Pressable } from "@effect/ui-native/kit/Pressable"
import { VirtualList } from "@effect/ui-native/kit/VirtualList"
import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { formatTime } from "../../../../domain/Time.ts"
import { Badge } from "../../../../native/Badge.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { Icon } from "../../../../native/Icon.ts"
import { drawsLargeTitle, LargeTitle, PageProp, pageScroll } from "../../../../native/LargeTitle.ts"
import { RowSeparator } from "../../../../native/Separator.ts"
import { themed, themeOf, themeSource, pressFeedback } from "../../../../native/Theme.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { count, money } from "../../domain/Shop.ts"
import type { Order } from "../../domain/Store.ts"
import { ListMyOrders } from "../../queries/ListMyOrders.ts"
import { StoreRoute } from "../../routes.ts"
import { shopper } from "../../services/seed.ts"
import { ReloadStore } from "../../queries/ReloadStore.ts"
import { orderStatus } from "./Bits.ts"

// The shopper's account on a phone: who's signed in, links to their addresses and returns, and their orders, newest first, each with
// where it stands and its total. An order opens over the list.

const AccountMessage = UiSchema.TaggedEnum({ PressedRetry: {}, PressedOrder: { id: Schema.String }, PressedAddresses: {}, PressedReturns: {} })

const ROW = 72

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	list: { flex: 1 },
	content: { paddingBottom: t.space.xxl },
	who: { padding: t.space.xl, gap: t.space.xxs },
	// under the large title, which brings its own space
	whoUnder: { paddingTop: 0 },
	name: { ...t.type.section, color: t.color.fg },
	meta: { ...t.type.meta, color: t.color.muted },
	heading: { ...t.type.meta, color: t.color.muted, fontWeight: t.weight.semibold, paddingHorizontal: t.space.xl, paddingTop: t.space.lg, paddingBottom: t.space.xs },
	row: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: ROW, paddingHorizontal: t.space.xl, paddingVertical: t.space.md, backgroundColor: t.color.panel },
	rowPressed: { backgroundColor: t.color.hover },
	text: { flex: 1, minWidth: 0, gap: t.space.xxs },
	number: { ...t.type.body, fontSize: t.font.lg, color: t.color.fg, fontVariant: ["tabular-nums"] },
	end: { alignItems: "flex-end", gap: t.space.xs },
	total: { ...t.type.body, color: t.color.fg, fontVariant: ["tabular-nums"] },
	place: { flexDirection: "row", alignItems: "center", minHeight: 52, paddingHorizontal: t.space.xl, backgroundColor: t.color.panel },
	placeLabel: { ...t.type.body, flex: 1, color: t.color.fg },
} as const))

const placedOn = (iso: string) => formatTime(iso, {}, { dateStyle: "medium" })

export const AccountScreen = Native.component({
	name: "AccountScreen",
	props: Schema.Struct({ page: Schema.optional(PageProp) }),
	model: Schema.Struct({}),
	message: AccountMessage,
	reads: { theme: themeSource },
	queries: { orders: { query: ListMyOrders, args: () => ({}) } },
}).make({
	init: () => ({}),
	update: {
		PressedRetry: ($) => $.run(ReloadStore.make()),
		PressedOrder: ($, { id }) => $.run(Router.push(StoreRoute, StoreRoute.AccountOrder({ params: { id } })).pipe(Command.asNoop)),
		PressedAddresses: ($) => $.run(Router.push(StoreRoute, StoreRoute.Addresses()).pipe(Command.asNoop)),
		PressedReturns: ($) => $.run(Router.push(StoreRoute, StoreRoute.Returns()).pipe(Command.asNoop)),
	},
	view: (h) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const orders = [...AsyncResult.getOrElse(h.queries.orders, () => [])].sort((a, b) => b.placedAt.localeCompare(a.placedAt))

		const row = (order: Order, last: boolean) => {
			const status = orderStatus(order.fulfillment)
			const items = count(order.lines.reduce((n, l) => n + l.quantity, 0), "item")
			return Pressable(h, { onPress: AccountMessage.PressedOrder({ id: order.id }), props: { ...pressFeedback(s.rowPressed) } })
				.key(order.id)
				.style(s.row)
				.prop("role", "button")
				.prop("accessibilityLabel", `Order ${order.number}, ${status.label}, ${placedOn(order.placedAt)}, ${items}, ${money(order.total)}`)
				.prop("testID", `order-row-${order.id}`)
				.children(
					h.view.style(s.text).children(
						h.text.style(s.number).children(`Order ${order.number}`),
						h.text.style(s.meta).children(`${placedOn(order.placedAt)} · ${items}`),
					),
					h.view.style(s.end).children(
						Badge(h, { label: status.label, tone: status.tone, size: "sm" }),
						h.text.style(s.total).children(money(order.total)),
					),
					!last && RowSeparator(h),
				)
		}

		const place = (label: string, onPress: typeof AccountMessage.Type, testID: string, last = false) =>
			Pressable(h, { onPress, props: { ...pressFeedback(s.rowPressed) } }).style(s.place).prop("role", "link").prop("accessibilityLabel", label).prop("testID", testID).children(
				h.text.style(s.placeLabel).children(label),
				Icon(h, "forward", { size: 16, color: theme.color.faint }),
				!last && RowSeparator(h),
			)
		const page = h.props.page
		const who = h.view.key("who").children(
			LargeTitle(h, page),
			h.view.style(drawsLargeTitle(h, page) ? { ...s.who, ...s.whoUnder } : s.who).children(
				h.text.style(s.name).prop("role", "heading").children(shopper.name),
				h.text.style(s.meta).children(shopper.email),
			),
			place("Addresses", AccountMessage.PressedAddresses(), "account-addresses"),
			place("Returns", AccountMessage.PressedReturns(), "account-returns", true),
		)
		const heading = h.text.key("orders").style(s.heading).prop("role", "heading").children(orders.length === 0 ? "Orders" : `Orders · ${orders.length}`)

		if (!AsyncResult.isSuccess(h.queries.orders)) return h.view.style(s.screen).children(LargeTitle(h, page), QueryView(h, h.queries.orders, { label: "Loading your orders", fill: true, retry: AccountMessage.PressedRetry(), ready: () => null }))
		if (orders.length === 0) return h.view.style(s.screen).children(who, EmptyState(h, { title: "No orders yet", hint: "Orders you place show here, with where each one is." }))
		if (orders.length <= 50) return h.scroll.style(s.list).contentContainerStyle(s.content).pipe(pageScroll(h, page)).children(who, heading, ...orders.map((o, i) => row(o, i === orders.length - 1)))
		return VirtualList(h, {
			props: { keys: orders.map((o) => o.id), itemSize: ROW },
			view: (v) => v.list(h.scroll.style(s.list).contentContainerStyle(s.content).pipe(pageScroll(h, page))).children(who, heading, ...v.items.map((index) => v.item({ element: row(orders[index]!, index === orders.length - 1), index }))),
		})
	},
})
