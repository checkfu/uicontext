import { Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import { QueryView } from "../../../../QueryView.ts"
import { EmptyState } from "../../../../States.ts"
import { Skeleton, SkeletonGroup } from "../../../../Skeleton.ts"
import { sx } from "../../../../Sx.ts"
import { color, corner, font, motion, space, stroke, weight } from "../../../../tokens.stylex.ts"
import { AccountFrame, day, Pill, shopperStatus } from "../../components/Account.ts"
import { linkButton } from "../../components/Bits.ts"
import { ProductArt } from "../../components/ProductArt.ts"
import { count, moneyExact } from "../../domain/Shop.ts"
import type { Order } from "../../domain/Store.ts"
import { ListMyOrders } from "../../queries/ListMyOrders.ts"
import { ReloadStore } from "../../queries/ReloadStore.ts"
import { accountOrderHref, collectionHref } from "../../routes.ts"
import { StoreLive } from "../../services/Store.ts"
import { localeOf, localeSource } from "../../../../Locale.ts"

// `/account`: the shopper's orders, newest first, each with where it stands and what's in it. A
// whole row opens the order, with its tracking.

export const AccountPageMessage = UiSchema.TaggedEnum({ ClickedRetry: {} })

const styles = stylex.create({
	list: { listStyle: "none", margin: 0, padding: 0, display: "grid", gap: space.md },
	row: {
		display: "grid", gridTemplateColumns: { default: "minmax(0, 1fr) auto", "@container (max-width: 560px)": "minmax(0, 1fr)" }, gap: space.lg, alignItems: "center",
		padding: space.lg, borderRadius: `calc(${corner.control} + 4px)`, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: { default: color.line, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.lineStrong } },
		backgroundColor: color.panel, color: color.fg, textDecoration: "none", transitionProperty: "border-color", transitionDuration: motion.fast,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, outlineOffset: 2,
	},
	main: { display: "grid", gap: space.sm, minInlineSize: 0 },
	line1: { display: "flex", alignItems: "center", gap: space.md, flexWrap: "wrap" },
	number: { fontWeight: weight.semibold, fontVariantNumeric: "tabular-nums" },
	meta: { color: color.muted, fontSize: font.sm },
	thumbs: { display: "flex", gap: space.sm, alignItems: "center" },
	thumb: { inlineSize: 44, aspectRatio: "4 / 5", borderRadius: corner.tag, overflow: "hidden", flexShrink: 0 },
	more: { color: color.muted, fontSize: font.sm },
	total: { fontWeight: weight.semibold, fontVariantNumeric: "tabular-nums", textAlign: { default: "end", "@container (max-width: 560px)": "start" } },
	loading: { display: "grid", gap: space.md },
	box: { blockSize: 108, borderRadius: corner.card },
})

export const AccountPageNoDeps = Html.component({
	name: "AccountPage",
	props: Schema.Struct({ now: Schema.String }),
	model: Schema.Struct({}),
	message: AccountPageMessage,
	reads: { locale: localeSource },
	queries: { orders: { query: ListMyOrders, args: () => ({}) } },
}).make({
	init: () => ({}),
	update: { ClickedRetry: ($) => $.run(ReloadStore.make()) },
	view: (h) => AccountFrame(h, "orders", QueryView(h, h.queries.orders, {
		label: "Loading your orders",
		fill: true,
		loading: () => SkeletonGroup(h, { label: "Loading your orders" }).children(h.div.attrs(sx(styles.loading)).children([0, 1, 2].map((i) => Skeleton(h, { style: styles.box }).key(String(i))))),
		isEmpty: (orders) => orders.length === 0,
		empty: () => EmptyState(h, { headingLevel: 2, title: "No orders yet", hint: "When you buy something, it shows here with its tracking.", actions: [h.a.attrs({ href: collectionHref("new"), ...linkButton({ tone: "primary" }) }).children("Shop new arrivals")] }),
		copy: { Unreachable: "Couldn’t load your orders." },
		retry: AccountPageMessage.ClickedRetry(),
		ready: (orders) => h.ul.attrs({ "aria-label": "Your orders", ...sx(styles.list) }).children(orders.map((o) => h.li.key(o.id).children(OrderRow(h, o)))),
	})),
})

const OrderRow = <M>(h: Html.H<M>, order: Order) => {
	const status = shopperStatus(order.fulfillment)
	const items = order.lines.reduce((n, l) => n + l.quantity, 0)
	return h.a.attrs({ href: accountOrderHref(order.id), "aria-label": `Order ${order.number}, ${status.label}, ${moneyExact(order.total, localeOf(h, undefined) ?? "en-US")}`, ...sx(styles.row) }).children(
		h.div.attrs(sx(styles.main)).children(
			h.div.attrs(sx(styles.line1)).children(h.span.attrs(sx(styles.number)).children(order.number), Pill(h, status.label, status.tone)),
			h.span.attrs(sx(styles.meta)).children(`Placed ${day(order.placedAt, localeOf(h, undefined) ?? "en-US")} · ${count(items, "item", "items", localeOf(h, undefined) ?? "en-US")}`),
			h.div.attrs({ "aria-hidden": "true", ...sx(styles.thumbs) }).children(
				order.lines.slice(0, 4).map((l) => h.span.key(l.variant).attrs(sx(styles.thumb)).children(ProductArt(h, { kind: l.kind, color: l.color }))),
				order.lines.length > 4 && h.span.attrs(sx(styles.more)).children(`+${order.lines.length - 4}`),
			),
		),
		h.span.attrs(sx(styles.total)).children(moneyExact(order.total, localeOf(h, undefined) ?? "en-US")),
	)
}

export const AccountPage = AccountPageNoDeps.pipe(Component.provide(ListMyOrders.layer.pipe(Layer.provide(StoreLive))))
