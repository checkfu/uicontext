import { Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { frame } from "../../../AppFrame.ts"
import { Button, ButtonLink } from "../../../Button.ts"
import { formatCount } from "../../../domain/Format.ts"
import { InlineNotice } from "../../../InlineNotice.ts"
import { localeOf, localeSource } from "../../../Locale.ts"
import { NumberInput } from "../../../NumberInput.ts"
import { QueryView } from "../../../QueryView.ts"
import { SkeletonList } from "../../../Skeleton.ts"
import { EmptyState } from "../../../States.ts"
import { sx } from "../../../Sx.ts"
import { color, corner, density, font, leading, space, stroke, weight } from "../../../tokens.stylex.ts"
import { Reload } from "../../shared/Reload.ts"
import { ProductArt } from "../components/ProductArt.ts"
import { page, TotalsList } from "../components/shopStyles.ts"
import { type BasketLine, countOf, MOST, optionsOf, quantityOf, totalsOf } from "../domain/Basket.ts"
import { priceText } from "../domain/Money.ts"
import { GetBasket } from "../queries/GetBasket.ts"
import { catalogHref, checkoutHref, productHref } from "../routes.ts"
import { ShopLive } from "../services/Shop.ts"

// `/basket`: what's in it, how many, and what it comes to. The lines and the totals are drawn from
// the basket query, which carries the optimistic edits, so both change as a button is pressed.

export const BasketPageMessage = UiSchema.TaggedEnum({
	/** a number being typed or stepped; null while the field is empty */
	UpdatedQuantity: { variant: Schema.String, quantity: Schema.NullOr(Schema.Finite) },
	CommittedQuantity: { variant: Schema.String, quantity: Schema.NullOr(Schema.Finite) },
	ClickedRemove: { variant: Schema.String },
	ClickedRetry: {},
})

export const BasketPageEvents = UiSchema.TaggedEnum({
	RequestedQuantity: { variant: Schema.String, quantity: Schema.Int },
	RequestedRemove: { variant: Schema.String },
})

export const BasketPageNoDeps = Html.component({
	name: "BasketPage",
	props: Schema.Struct({}),
	/** the field being typed in: its number isn't the basket's until the person is done */
	model: Schema.Struct({ typing: Schema.NullOr(Schema.Struct({ variant: Schema.String, quantity: Schema.NullOr(Schema.Finite) })) }),
	message: BasketPageMessage,
	events: BasketPageEvents,
	reads: { locale: localeSource },
	queries: { basket: { query: GetBasket, args: () => ({}) } },
}).make({
	init: () => ({ typing: null }),
	update: {
		UpdatedQuantity: ($, { variant, quantity }) => $.evolve({ typing: { variant, quantity } }),
		// a field left empty goes back to the number it had
		CommittedQuantity: ($, { variant, quantity }) => {
			const done = $.evolve({ typing: null })
			if (quantity === null) return done
			const wanted = Math.max(1, Math.min(MOST, Math.round(quantity)))
			const had = AsyncResult.isSuccess($.queries.basket) ? quantityOf($.queries.basket.value, variant) : 0
			// leaving a field untouched commits it too
			return wanted === had ? done : done.emit(BasketPageEvents.RequestedQuantity({ variant, quantity: wanted }))
		},
		ClickedRemove: ($, { variant }) => $.evolve({ typing: null }).emit(BasketPageEvents.RequestedRemove({ variant })),
		ClickedRetry: ($) => $.run(Reload.make()),
	},
	view: (h, { typing }) => {
		const locale = localeOf(h, undefined) ?? "en-US"
		const line = (l: BasketLine) => {
			const quantity = typing?.variant === l.variant ? typing.quantity : l.quantity
			return h.li.key(l.variant).attrs(sx(styles.line)).children(
				ProductArt(h, { art: l.art, color: l.color, style: styles.art }),
				h.div.attrs(sx(styles.what)).children(
					h.a.attrs({ href: productHref(l.product, { color: l.color.id, ...(l.size === null ? {} : { size: l.size }) }), dir: "auto", ...sx(styles.name) }).children(l.name),
					h.p.attrs({ dir: "auto", ...sx(page.note, styles.options) }).children(optionsOf(l)),
					h.p.attrs(sx(page.note)).children(`${priceText(l.price, locale)} each`),
					l.left < l.quantity && InlineNotice(h, { size: "sm", tone: "warning", text: l.left === 0 ? "Sold out since you added it." : `Only ${l.left} left. Choose fewer to order.` }),
				),
				h.p.attrs(sx(styles.sum)).children(priceText(l.price * l.quantity, locale)),
				h.div.attrs({ role: "group", "aria-label": `${l.name}, ${optionsOf(l)}`, ...sx(styles.controls) }).children(
					NumberInput(h, {
						key: l.variant, label: "Quantity", scrub: false, value: quantity, min: 1, max: MOST, format: { maximumFractionDigits: 0 }, style: styles.quantity,
						onChange: (value) => BasketPageMessage.UpdatedQuantity({ variant: l.variant, quantity: value }),
						onCommit: (value) => BasketPageMessage.CommittedQuantity({ variant: l.variant, quantity: value }),
					}),
					Button(h, { emphasis: "ghost" }).attrs({ "aria-label": `Remove ${l.name}, ${optionsOf(l)}` }).on("click", BasketPageMessage.ClickedRemove({ variant: l.variant })).children("Remove"),
				),
			)
		}
		return h.div.attrs(sx(frame.page)).children(h.div.attrs(sx(frame.scroll)).children(h.div.attrs(sx(page.body)).children(
			h.h1.attrs(sx(page.title)).children("Your basket"),
			QueryView(h, h.queries.basket, {
				label: "Loading your basket",
				loading: () => SkeletonList(h, { label: "Loading your basket", shape: "rows", count: 4 }),
				copy: { Unreachable: "Couldn’t load your basket." },
				retry: BasketPageMessage.ClickedRetry(),
				isEmpty: ({ lines }) => lines.length === 0,
				empty: () => EmptyState(h, { headingLevel: 2, art: "tray", title: "Your basket is empty", hint: "Add something and it shows here.", actions: [ButtonLink(h, catalogHref(), { size: "sm" }).children("Look around the shop")] }),
				ready: (basket) => h.div.attrs(sx(page.split)).children(
					h.ul.attrs({ "aria-label": "In your basket", ...sx(styles.lines) }).children(basket.lines.map(line)),
					h.section.attrs({ "aria-labelledby": "basket-summary", ...sx(page.summary) }).children(
						h.h2.attrs({ id: "basket-summary", ...sx(page.summaryTitle) }).children(formatCount(countOf(basket), "item", "items", locale)),
						TotalsList(h, totalsOf(basket.lines, "standard"), "standard", locale),
						ButtonLink(h, checkoutHref(), { tone: "primary", size: "lg", style: page.wide }).children("Check out"),
						h.p.attrs(sx(page.note)).children("Prices include tax. A basket doesn’t hold stock, so popular things can sell out."),
					),
				),
			}),
		)))
	},
})

const small = "@container (max-width: 639px)"
const styles = stylex.create({
	lines: { display: "grid", margin: 0, padding: 0, listStyle: "none", minInlineSize: 0 },
	line: {
		display: "grid", alignItems: "start", columnGap: space.xl, rowGap: space.md, minInlineSize: 0, paddingBlock: space.xl,
		gridTemplateColumns: { default: "96px minmax(0, 1fr) auto", [small]: "72px minmax(0, 1fr)" },
		borderBlockEndWidth: stroke.hairline, borderBlockEndStyle: "solid", borderBlockEndColor: color.line,
	},
	art: { gridRowStart: "1", gridRowEnd: "span 2" },
	what: { display: "grid", gap: space.xxs, minInlineSize: 0 },
	name: { paddingBlock: { default: 0, "@media (pointer: coarse)": `calc((${density.control} - 1lh) / 2)` }, fontSize: font.base, fontWeight: weight.medium, lineHeight: leading.label, color: color.fg, textDecoration: "none", overflowWrap: "anywhere", borderRadius: corner.tag, outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, outlineOffset: stroke.focusGap },
	options: { overflowWrap: "anywhere" },
	sum: { margin: 0, gridColumn: { default: "3", [small]: "2" }, gridRow: { default: "1", [small]: "2" }, fontWeight: weight.medium, fontVariantNumeric: "tabular-nums", overflowWrap: "anywhere" },
	controls: { display: "flex", flexWrap: "wrap", alignItems: "end", gap: space.md, gridColumn: { default: "2 / -1", [small]: "2" } },
	quantity: { inlineSize: 132 },
})

export const BasketPage = BasketPageNoDeps.pipe(Component.provide(GetBasket.layer.pipe(Layer.provide(ShopLive))))
