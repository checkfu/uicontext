import { Command, Component, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import { frame } from "../../../AppFrame.ts"
import { ButtonLink } from "../../../Button.ts"
import { DescriptionList } from "../../../DescriptionList.ts"
import { formatTime } from "../../../domain/Time.ts"
import { localeOf, localeSource } from "../../../Locale.ts"
import { QueryView } from "../../../QueryView.ts"
import { SkeletonList } from "../../../Skeleton.ts"
import { sx } from "../../../Sx.ts"
import { font, leading, space, weight } from "../../../tokens.stylex.ts"
import { timeZone } from "../../shared/clock.ts"
import { Reload } from "../../shared/Reload.ts"
import { ProductArt } from "../components/ProductArt.ts"
import { deliveryLabel, page, TotalsList } from "../components/shopStyles.ts"
import { type BasketLine, optionsOf } from "../domain/Basket.ts"
import { priceText } from "../domain/Money.ts"
import { GetOrder } from "../queries/GetOrder.ts"
import { catalogHref, ShopRoute } from "../routes.ts"
import { ShopLive } from "../services/Shop.ts"

// `/orders/:id`: the confirmation. It reads the order back from the service rather than carrying it
// over from checkout, so the link works again later.

export const OrderPageMessage = UiSchema.TaggedEnum({ ClickedRetry: {}, ClickedShop: {} })

export const OrderPageNoDeps = Html.component({
	name: "OrderPage",
	props: Schema.Struct({ id: Schema.String }),
	model: Schema.Struct({}),
	message: OrderPageMessage,
	reads: { locale: localeSource },
	queries: { order: { query: GetOrder, args: ({ props }) => ({ id: props.id }) } },
}).make({
	init: () => ({}),
	update: {
		ClickedRetry: ($) => $.run(Reload.make()),
		ClickedShop: ($) => $.run(Router.push(ShopRoute, ShopRoute.Catalog({ search: {} })).pipe(Command.asNoop)),
	},
	view: (h) => {
		const locale = localeOf(h, undefined) ?? "en-US"
		const line = (l: BasketLine) => h.li.key(l.variant).attrs(sx(styles.line)).children(
			ProductArt(h, { art: l.art, color: l.color, style: styles.art }),
			h.span.attrs(sx(styles.what)).children(
				h.span.attrs({ dir: "auto", ...sx(styles.name) }).children(l.name),
				h.span.attrs({ dir: "auto", ...sx(page.note) }).children(`${optionsOf(l)} × ${l.quantity}`),
			),
			h.span.attrs(sx(styles.sum)).children(priceText(l.price * l.quantity, locale)),
		)
		return h.div.attrs(sx(frame.page)).children(h.div.attrs(sx(frame.scroll)).children(h.div.attrs(sx(page.body, styles.body)).children(
			QueryView(h, h.queries.order, {
				label: "Loading your order",
				fill: true,
				loading: () => SkeletonList(h, { label: "Loading your order", shape: "rows", count: 6 }),
				copy: {
					Unreachable: "Couldn’t load this order.",
					OrderNotFound: { sentence: "We can’t find this order", nextStep: "Check the number. The sample shop forgets its orders when the page reloads.", action: "Go to the shop" },
				},
				retry: OrderPageMessage.ClickedRetry(),
				recover: { OrderNotFound: OrderPageMessage.ClickedShop() },
				ready: ({ id, placed, lines, details, totals }) => [
					h.div.attrs(sx(styles.head)).children(
						h.h1.attrs(sx(page.title)).children("Thank you. Your order is in."),
						h.p.attrs(sx(page.note, styles.wrap)).children(`Order ${id}. A real shop would now email ${details.email}. This one is a sample, so no payment was taken and nothing will be sent.`),
					),
					DescriptionList(h, {
						label: "Order",
						items: [
							{ term: "Order number", value: id, copy: id },
							{ term: "Placed", value: formatTime(placed, { locale, timeZone }, { dateStyle: "long", timeStyle: "short" }) },
							{ term: "Going to", value: [details.name, details.line1, details.line2, details.city, details.postcode, details.country].filter((part) => part !== undefined && part.trim() !== "").join(", ") },
							{ term: "Delivery", value: deliveryLabel[details.delivery] },
						],
					}),
					h.section.attrs({ "aria-labelledby": "order-items", ...sx(page.summary) }).children(
						h.h2.attrs({ id: "order-items", ...sx(page.summaryTitle) }).children("What you ordered"),
						h.ul.attrs({ "aria-label": "Items", ...sx(styles.lines) }).children(lines.map(line)),
						TotalsList(h, totals, details.delivery, locale),
					),
					h.div.children(ButtonLink(h, catalogHref()).children("Keep looking around")),
				],
			}),
		)))
	},
})

const styles = stylex.create({
	body: { maxInlineSize: 720 },
	head: { display: "grid", gap: space.md },
	wrap: { overflowWrap: "anywhere" },
	lines: { display: "grid", gap: space.lg, margin: 0, padding: 0, listStyle: "none" },
	line: { display: "grid", gridTemplateColumns: "56px minmax(0, 1fr) auto", alignItems: "center", gap: space.lg, fontSize: font.base, lineHeight: leading.label },
	art: { inlineSize: 56 },
	what: { display: "grid", gap: space.xxs, minInlineSize: 0, overflowWrap: "anywhere" },
	name: { fontWeight: weight.medium },
	sum: { fontVariantNumeric: "tabular-nums" },
})

export const OrderPage = OrderPageNoDeps.pipe(Component.provide(GetOrder.layer.pipe(Layer.provide(ShopLive))))
