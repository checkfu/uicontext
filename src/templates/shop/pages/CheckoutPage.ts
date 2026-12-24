import { Command, Component, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Option, Schema } from "effect"
import { frame } from "../../../AppFrame.ts"
import { Button, ButtonLabel, ButtonLink } from "../../../Button.ts"
import { FormField, Input, Select } from "../../../FormControls.ts"
import { fieldId, focusField, make } from "../../../forms/Form.ts"
import { ErrorSummary, FieldGrid, FormBody, fullRow } from "../../../forms/FormLayout.ts"
import { InlineNotice } from "../../../InlineNotice.ts"
import { localeOf, localeSource } from "../../../Locale.ts"
import { QueryView } from "../../../QueryView.ts"
import { RadioGroup } from "../../../RadioGroup.ts"
import { SkeletonList } from "../../../Skeleton.ts"
import { EmptyState } from "../../../States.ts"
import { sx } from "../../../Sx.ts"
import { font, leading, space, weight } from "../../../tokens.stylex.ts"
import { Reload } from "../../shared/Reload.ts"
import { deliveryHint, deliveryLabel, page, TotalsList } from "../components/shopStyles.ts"
import { type Basket, Delivery, deliveryCost, optionsOf, totalsOf } from "../domain/Basket.ts"
import { priceText } from "../domain/Money.ts"
import { countries, OrderDetails } from "../domain/Order.ts"
import { GetBasket } from "../queries/GetBasket.ts"
import { basketHref, catalogHref, ShopRoute } from "../routes.ts"
import { ShopLive } from "../services/Shop.ts"
import { PlaceOrder } from "../writes.ts"

// `/checkout`: where the order goes, how fast, and a last look at what's in it. The rules are in
// `OrderDetails`. There is no payment step and no card field, and the page says so.

const Details = make(OrderDetails)
type Name = (typeof Details.names)[number]

export const CheckoutPageMessage = UiSchema.TaggedEnum({
	UpdatedField: { name: Schema.String, value: Schema.String },
	BlurredField: { name: Schema.String },
	Submitted: {},
	PlacedOrder: { id: Schema.String },
	FailedOrder: { reason: Schema.String },
	ClickedRetry: {},
})

const FORM = "checkout"

export const CheckoutPageNoDeps = Html.component({
	name: "CheckoutPage",
	props: Schema.Struct({}),
	model: Schema.Struct({ form: Details.State, placing: Schema.Boolean }),
	message: CheckoutPageMessage,
	reads: { locale: localeSource },
	queries: { basket: { query: GetBasket, args: () => ({}) } },
	restore: (model) => ({ ...model, placing: false }),
}).make({
	init: () => ({ form: Details.init({ name: "", email: "", line1: "", line2: "", city: "", postcode: "", country: "", delivery: "standard" }), placing: false }),
	update: {
		UpdatedField: ($, { name, value }) => ($.model.placing ? $.model : $.evolve({ form: (form) => Details.change(form, name, value) })),
		BlurredField: ($, { name }) => $.evolve({ form: (form) => Details.blur(form, name) }),
		Submitted: ($) => {
			if ($.model.placing) return $.model
			const form = Details.submit($.model.form)
			const checked = Details.validate(form)
			return Option.match(checked.value, {
				onNone: () => {
					const first = checked.firstError()
					return first === undefined ? $.evolve({ form }) : $.evolve({ form }).run(focusField(FORM, first))
				},
				onSome: (details) => $.evolve({ form, placing: true }).run(PlaceOrder.make({ details }).pipe(Command.match({
					onSuccess: (id) => CheckoutPageMessage.PlacedOrder({ id }),
					onFailure: (error) => CheckoutPageMessage.FailedOrder({ reason: error._tag === "OrderRefused" ? error.reason : "Couldn’t reach the shop, so nothing was ordered. Try again." }),
				}))),
			})
		},
		// in checkout's place, so Back from the confirmation doesn't open an empty checkout
		PlacedOrder: ($, { id }) => $.run(Router.replace(ShopRoute, ShopRoute.Order({ params: { id } }), { scroll: true }).pipe(Command.asNoop)),
		FailedOrder: ($, { reason }) => $.evolve({ placing: false, form: (form) => Details.reject(form, { "": reason }) }),
		ClickedRetry: ($) => $.run(Reload.make()),
	},
	view: (h, { form, placing }) => {
		const locale = localeOf(h, undefined) ?? "en-US"
		const checked = Details.validate(form)
		const values = form.values
		const delivery = Schema.is(Delivery)(values.delivery) ? values.delivery : "standard"
		const text = (name: Name, label: string, autocomplete: string, options: { readonly type?: string; readonly optional?: boolean; readonly full?: boolean } = {}) => {
			const { error } = checked.field(name)
			return FormField(h, {
				id: fieldId(FORM, name), label, required: options.optional !== true, optional: options.optional === true,
				...(error === undefined ? {} : { error }), ...(options.full === true ? { style: fullRow } : {}),
			}, (attrs) => Input(h, { invalid: error !== undefined }).attrs({ ...attrs, type: options.type ?? "text", autocomplete, readonly: placing ? "" : undefined })
				.value(values[name])
				.on("input", ({ value }) => CheckoutPageMessage.UpdatedField({ name, value }))
				.on("blur", CheckoutPageMessage.BlurredField({ name })))
		}
		const country = checked.field("country").error
		const orderForm = (basket: Basket) => {
			const subtotal = totalsOf(basket.lines, "express").subtotal
			return h.form.attrs({ id: FORM, novalidate: "", "aria-label": "Checkout", ...sx(page.split) }).on("submit", CheckoutPageMessage.Submitted()).children(
				FormBody(h, [
					ErrorSummary(h, { form: FORM, errors: checked.errors, submits: form.submits, formError: checked.formError }),
					h.h2.attrs(sx(page.summaryTitle)).children("Where it’s going"),
					FieldGrid(h, [
						text("name", "Full name", "name"),
						text("email", "Email", "email", { type: "email" }),
						text("line1", "Street address", "address-line1", { full: true }),
						text("line2", "Apartment or floor", "address-line2", { optional: true, full: true }),
						text("city", "City or town", "address-level2"),
						text("postcode", "Postcode or ZIP code", "postal-code"),
						FormField(h, { id: fieldId(FORM, "country"), label: "Country", required: true, style: fullRow, ...(country === undefined ? {} : { error: country }) }, (attrs) =>
							Select(h, { invalid: country !== undefined }).attrs({ ...attrs, autocomplete: "country-name", disabled: placing ? "" : undefined })
								.value(values.country)
								.on("change", ({ value }) => CheckoutPageMessage.UpdatedField({ name: "country", value }))
								.on("blur", CheckoutPageMessage.BlurredField({ name: "country" }))
								.children(h.option.attrs({ value: "" }).children("Choose a country"), countries.map((name) => h.option.attrs({ value: name }).children(name)))),
					]),
					RadioGroup(h, {
						id: fieldId(FORM, "delivery"), key: "delivery", label: "Delivery", value: delivery, readOnly: placing,
						options: Delivery.literals.map((value) => ({ value, label: deliveryLabel[value], description: deliveryHint(value, deliveryCost(subtotal, value), locale) })),
						onChange: (value) => CheckoutPageMessage.UpdatedField({ name: "delivery", value }),
					}),
				]),
				h.section.attrs({ "aria-labelledby": "checkout-summary", ...sx(page.summary) }).children(
					h.h2.attrs({ id: "checkout-summary", ...sx(page.summaryTitle) }).children("Your order"),
					h.ul.attrs({ "aria-label": "Items", ...sx(styles.items) }).children(basket.lines.map((l) => h.li.key(l.variant).attrs(sx(styles.item)).children(
						h.span.attrs(sx(styles.itemWhat)).children(
							h.span.attrs({ dir: "auto", ...sx(styles.itemName) }).children(l.name),
							h.span.attrs({ dir: "auto", ...sx(page.note) }).children(`${optionsOf(l)} × ${l.quantity}`),
						),
						h.span.attrs(sx(styles.itemSum)).children(priceText(l.price * l.quantity, locale)),
					))),
					TotalsList(h, totalsOf(basket.lines, delivery), delivery, locale),
					InlineNotice(h, { size: "sm", text: "This is a sample shop. We don’t ask for a card, take a payment or send anything." }),
					Button(h, { tone: "primary", size: "lg", type: "submit", style: page.wide }).attrs({ "aria-disabled": placing ? "true" : undefined }).children(ButtonLabel(h, placing, "Place order", "Placing your order…")),
					ButtonLink(h, basketHref(), { emphasis: "ghost", style: page.wide }).children("Change your basket"),
				),
			)
		}
		return h.div.attrs(sx(frame.page)).children(h.div.attrs(sx(frame.scroll)).children(h.div.attrs(sx(page.body)).children(
			h.h1.attrs(sx(page.title)).children("Checkout"),
			QueryView(h, h.queries.basket, {
				label: "Loading your order",
				loading: () => SkeletonList(h, { label: "Loading your order", shape: "rows", count: 6 }),
				copy: { Unreachable: "Couldn’t load your order." },
				retry: CheckoutPageMessage.ClickedRetry(),
				// the basket empties as the order is placed, a moment before the confirmation opens
				isEmpty: ({ lines }) => lines.length === 0 && !placing,
				empty: () => EmptyState(h, { headingLevel: 2, art: "tray", title: "There’s nothing to check out", hint: "Your basket is empty.", actions: [ButtonLink(h, catalogHref(), { size: "sm" }).children("Look around the shop")] }),
				ready: orderForm,
			}),
		)))
	},
})

const styles = stylex.create({
	items: { display: "grid", gap: space.md, margin: 0, padding: 0, listStyle: "none" },
	item: { display: "flex", justifyContent: "space-between", gap: space.lg, fontSize: font.base, lineHeight: leading.label },
	itemWhat: { display: "grid", gap: space.xxs, minInlineSize: 0, overflowWrap: "anywhere" },
	itemName: { fontWeight: weight.medium },
	itemSum: { flexShrink: 0, fontVariantNumeric: "tabular-nums" },
})

export const CheckoutPage = CheckoutPageNoDeps.pipe(Component.provide(Layer.mergeAll(GetBasket.layer, PlaceOrder.layer).pipe(Layer.provide(ShopLive))))
