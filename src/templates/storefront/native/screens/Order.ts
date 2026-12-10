import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { formatTime } from "../../../../domain/Time.ts"
import { Badge } from "../../../../native/Badge.ts"
import { PageProp, pageScroll } from "../../../../native/LargeTitle.ts"
import { Button } from "../../../../native/Button.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { ReloadStore } from "../../queries/ReloadStore.ts"
import { addressLines, arrival, money, variantLabel } from "../../domain/Shop.ts"
import type { OrderLine } from "../../domain/Store.ts"
import { GetMyOrder } from "../../queries/GetMyOrder.ts"
import { StoreRoute } from "../../routes.ts"
import { orderStatus, Price, Tile } from "./Bits.ts"

// One order on a phone: where it stands, what's in it, where it's going and what it cost. Straight
// after checkout it opens as the confirmation: a thank-you, when it should arrive, and a way back to
// the shop.

const OrderMessage = UiSchema.TaggedEnum({ PressedRetry: {}, PressedKeepShopping: {} })

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	content: { padding: t.space.xl, gap: t.space.xl, paddingBottom: t.space.xxl * 2 },
	head: { gap: t.space.sm, alignItems: "flex-start" },
	title: { ...t.type.pageTitle, color: t.color.fg },
	meta: { ...t.type.meta, color: t.color.muted },
	section: { gap: t.space.md },
	heading: { ...t.type.section, color: t.color.fg },
	line: { flexDirection: "row", gap: t.space.md, alignItems: "center" },
	lineText: { flex: 1, minWidth: 0, gap: t.space.xxs },
	lineTitle: { ...t.type.body, color: t.color.fg },
	body: { ...t.type.body, color: t.color.fg },
	row: { flexDirection: "row", justifyContent: "space-between" },
	label: { ...t.type.body, color: t.color.muted },
	value: { ...t.type.body, color: t.color.fg, fontVariant: ["tabular-nums"] },
} as const))

export const OrderScreen = Native.component({
	name: "OrderScreen",
	props: Schema.Struct({ id: Schema.String, confirmation: Schema.Boolean, page: Schema.optional(PageProp) }),
	model: Schema.Struct({}),
	message: OrderMessage,
	reads: { theme: themeSource },
	queries: { order: { query: GetMyOrder, args: ({ props }) => ({ id: props.id }) } },
}).make({
	init: () => ({}),
	update: {
		PressedRetry: ($) => $.run(ReloadStore.make()),
		PressedKeepShopping: ($) => $.run(Router.replace(StoreRoute, StoreRoute.Home()).pipe(Command.asNoop)),
	},
	view: (h) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const result = h.queries.order
		if (!AsyncResult.isSuccess(result)) return h.view.style(s.screen).children(QueryView(h, result, { label: "Loading the order", fill: true, retry: OrderMessage.PressedRetry(), copy: { StoreNotFound: { sentence: "Order not found.", nextStep: "It may belong to another account, or the link is mistyped." } }, ready: () => null }))
		const order = result.value
		const status = orderStatus(order.fulfillment)
		const amount = (label: string, value: string) => h.view.key(label).style(s.row).prop("accessible", true).prop("accessibilityLabel", `${label}, ${value}`).children(h.text.style(s.label).children(label), h.text.style(s.value).children(value))
		const line = (l: OrderLine) => {
			const label = variantLabel(l)
			return h.view.key(l.variant).style(s.line).children(
				Tile(h, theme, { kind: l.kind, color: l.color }, 48),
				h.view.style(s.lineText).children(
					h.text.style(s.lineTitle).prop("numberOfLines", 2).children(l.quantity > 1 ? `${l.title} × ${l.quantity}` : l.title),
					label !== "" && h.text.style(s.meta).children(label),
				),
				Price(h, theme, { min: l.price * l.quantity, compareAt: null }),
			)
		}
		return h.scroll.style(s.screen).contentContainerStyle(s.content).pipe(pageScroll(h, h.props.page)).children(
			h.view.style(s.head).children(
				h.text.style(s.title).prop("role", "heading").children(h.props.confirmation ? "Thanks for your order" : `Order ${order.number}`),
				h.props.confirmation
					? h.text.style(s.body).children(`Order ${order.number} is in. A receipt is on its way to ${order.email}.`)
					: h.text.style(s.meta).children(`Placed ${formatTime(order.placedAt, {}, { dateStyle: "medium" })}`),
				Badge(h, { label: status.label, tone: status.tone }),
				order.fulfillment !== "delivered" && order.fulfillment !== "canceled" &&
					h.text.style(s.meta).children(`${order.delivery.label} · arrives ${arrival(order.placedAt.slice(0, 10), order.delivery.days)}`),
			),
			h.view.style(s.section).children(h.text.style(s.heading).prop("role", "heading").children("Items"), ...order.lines.map(line)),
			h.view.style(s.section).children(
				h.text.style(s.heading).prop("role", "heading").children("Ships to"),
				h.text.style(s.body).children(addressLines(order.address).join("\n")),
			),
			h.view.style(s.section).children(
				h.text.style(s.heading).prop("role", "heading").children("Paid"),
				amount("Subtotal", money(order.subtotal)),
				order.discount > 0 && amount(order.discountCode === null ? "Discount" : `Discount (${order.discountCode})`, `−${money(order.discount)}`),
				amount("Shipping", order.shipping === 0 ? "Free" : money(order.shipping)),
				amount("Tax", money(order.tax)),
				amount("Total", money(order.total)),
				order.refunded > 0 && amount("Refunded", `−${money(order.refunded)}`),
			),
			h.props.confirmation && Button(h, { label: "Keep shopping", onPress: OrderMessage.PressedKeepShopping(), testID: "keep-shopping" }),
		)
	},
})
