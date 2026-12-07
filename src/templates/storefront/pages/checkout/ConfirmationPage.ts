import { Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import { QueryView } from "../../../../QueryView.ts"
import { EmptyState } from "../../../../States.ts"
import { Skeleton, SkeletonGroup } from "../../../../Skeleton.ts"
import { sx } from "../../../../Sx.ts"
import { color, corner, font, space, stroke, weight, typography } from "../../../../tokens.stylex.ts"
import { BagLines, Summary } from "../../components/Bag.ts"
import { linkButton } from "../../components/Bits.ts"
import { addressLines, arrival, countryOf, localDay } from "../../domain/Shop.ts"
import type { Order } from "../../domain/Store.ts"
import { GetMyOrder } from "../../queries/GetMyOrder.ts"
import { isMissing, ReloadStore } from "../../queries/ReloadStore.ts"
import { accountOrderHref, collectionHref } from "../../routes.ts"
import { StoreLive } from "../../services/Store.ts"
import { timeZone } from "../../../shared/clock.ts"
import { iconStroke } from "../../../../IconStroke.ts"
import { localeOf, localeSource } from "../../../../Locale.ts"

// `/checkout/thank-you/:id`: the order is in. It says what was ordered, where it's going and when it
// should arrive, and where to follow it. It doesn't say the card was charged: the provider confirms
// the payment, and the receipt follows by email.

const styles = stylex.create({
	page: { containerType: "inline-size", inlineSize: "100%", maxInlineSize: 760, marginInline: "auto", boxSizing: "border-box", paddingInline: space.lg, paddingBlockStart: 48, display: "grid", gap: space.xxl },
	check: { inlineSize: 44, blockSize: 44, borderRadius: corner.pill, display: "grid", placeItems: "center", backgroundColor: `color-mix(in srgb, ${color.success} 14%, ${color.panel})`, color: color.success },
	head: { display: "grid", gap: space.md },
	eyebrow: { margin: 0, color: color.muted, fontSize: font.sm, fontVariantNumeric: "tabular-nums" },
	title: { margin: 0, fontSize: 32, fontWeight: `calc(${weight.semibold} + 50)`, letterSpacing: "-0.03em", lineHeight: 1.1 },
	lead: { margin: 0, color: color.muted, lineHeight: 1.6, maxInlineSize: "60ch", overflowWrap: "anywhere" },
	grid: { display: "grid", gridTemplateColumns: { default: "repeat(2, minmax(0, 1fr))", "@container (max-width: 520px)": "minmax(0, 1fr)" }, gap: space.lg },
	card: { display: "grid", gap: space.xs, alignContent: "start", padding: space.lg, borderRadius: corner.card, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, backgroundColor: color.panel, fontSize: font.sm },
	cardTitle: { margin: 0, fontFamily: typography.cardTitleFamily, fontWeight: typography.cardTitleWeight, letterSpacing: typography.cardTitleTracking, color: color.fg },
	cardText: { margin: 0, color: color.muted, lineHeight: 1.5, overflowWrap: "anywhere" },
	items: { display: "grid", gap: space.lg, padding: space.xl, borderRadius: `calc(${corner.card} + 4px)`, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, backgroundColor: color.panel },
	actions: { display: "flex", flexWrap: "wrap", gap: space.md },
	loading: { display: "grid", gap: space.lg },
	box: { blockSize: 120, borderRadius: corner.card },
})

export const ConfirmationPageMessage = UiSchema.TaggedEnum({ ClickedRetry: {} })

export const ConfirmationPageNoDeps = Html.component({
	name: "ConfirmationPage",
	props: Schema.Struct({ id: Schema.String, now: Schema.String }),
	model: Schema.Struct({}),
	message: ConfirmationPageMessage,
	reads: { locale: localeSource },
	queries: { order: { query: GetMyOrder, args: ({ props }) => ({ id: props.id }) } },
}).make({
	init: () => ({}),
	update: { ClickedRetry: ($) => $.run(ReloadStore.make()) },
	view: (h) => h.div.attrs(sx(styles.page)).children(isMissing(h.queries.order)
		? EmptyState(h, { headingLevel: 2, title: "We can’t find that order", hint: "Your orders are in your account.", actions: [h.a.attrs({ href: collectionHref("all") }).children("Keep shopping")] })
		: QueryView(h, h.queries.order, {
			label: "Loading your order",
			fill: true,
			loading: () => SkeletonGroup(h, { label: "Loading your order" }).children(h.div.attrs(sx(styles.loading)).children(Skeleton(h, { text: "xxl", lines: 2 }), Skeleton(h, { style: styles.box }), Skeleton(h, { style: styles.box }))),
			copy: { Unreachable: "Couldn’t load your order." },
			retry: ConfirmationPageMessage.ClickedRetry(),
			ready: (order) => Confirmed(h, order, h.props.now),
		})),
})

const Confirmed = <M>(h: Html.H<M>, order: Order, now: string) => {
	const first = order.address.name.split(" ")[0] ?? ""
	const rules = countryOf(order.address.country)
	return [
		h.div.key("head").attrs(sx(styles.head)).children(
			h.span.attrs({ "aria-hidden": "true", ...sx(styles.check) }).children(h.svg.attrs({ width: "22", height: "22", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "2.2", "stroke-linecap": "round", "stroke-linejoin": "round", ...sx(iconStroke.w220) }).children(h.path.attrs({ d: "m5 12.5 4.5 4.5L19 7.5" }))),
			h.p.attrs(sx(styles.eyebrow)).children(`Order ${order.number}`),
			h.h1.attrs({ tabindex: "-1", ...sx(styles.title) }).children(first === "" ? "Thanks, your order is in." : `Thanks, ${first}. Your order is in.`),
			h.p.attrs(sx(styles.lead)).children(`We’ve sent the details to ${order.email}. You’ll get another email with tracking once it ships.`),
		),
		h.div.key("cards").attrs(sx(styles.grid)).children(
			h.div.attrs(sx(styles.card)).children(h.p.attrs(sx(styles.cardTitle)).children("Shipping to"), ...addressLines(order.address).map((line) => h.p.key(line).attrs(sx(styles.cardText)).children(line))),
			h.div.attrs(sx(styles.card)).children(
				h.p.attrs(sx(styles.cardTitle)).children(order.delivery.label),
				h.p.attrs(sx(styles.cardText)).children(`Arrives ${arrival(localDay(order.placedAt || now, timeZone), order.delivery.days, localeOf(h, undefined) ?? "en-US")}`),
				h.p.attrs(sx(styles.cardTitle)).children("Payment"),
				h.p.attrs(sx(styles.cardText)).children(order.payment === "authorized" ? "Being confirmed by your payment provider. Nothing ships until it’s approved." : "Approved"),
			),
		),
		h.section.key("items").attrs({ "aria-label": "What you ordered", ...sx(styles.items) }).children(
			BagLines(h, { lines: order.lines.map((l) => ({ ...l, compareAt: null, stock: l.quantity })), readOnly: true }),
			Summary(h, { totals: { subtotal: order.subtotal, discount: order.discount, shipping: order.shipping, tax: order.tax, taxIncluded: rules.taxIncluded, total: order.total }, code: order.discountCode }),
		),
		h.div.key("actions").attrs(sx(styles.actions)).children(
			h.a.attrs({ href: accountOrderHref(order.id), ...linkButton({ tone: "primary" }) }).children("Track this order"),
			h.a.attrs({ href: collectionHref("all"), ...linkButton({}) }).children("Keep shopping"),
		),
	]
}

export const ConfirmationPage = ConfirmationPageNoDeps.pipe(Component.provide(GetMyOrder.layer.pipe(Layer.provide(StoreLive))))
