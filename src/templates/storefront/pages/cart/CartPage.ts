import { Command, Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Schema } from "effect"
import { Button } from "../../../../Button.ts"
import { FormField, Input, Select } from "../../../../FormControls.ts"
import { EmptyState } from "../../../../States.ts"
import { RadioGroup } from "../../../../RadioGroup.ts"
import { Skeleton, SkeletonGroup } from "../../../../Skeleton.ts"
import { sx, liveRegion } from "../../../../Sx.ts"
import { color, corner, font, space, stroke, weight, family } from "../../../../tokens.stylex.ts"
import { BagLines, FreeShipping, Summary } from "../../components/Bag.ts"
import { linkButton } from "../../components/Bits.ts"
import { arrival, countries, deliveryOptions, itemCount, money, subtotalOf, totalsOf, localDay } from "../../domain/Shop.ts"
import { Cart, CartTag } from "../../domain/Store.ts"
import { collectionHref, href, StoreRoute } from "../../routes.ts"
import { Store, StoreLive } from "../../services/Store.ts"
import { ShopPageEvents } from "../HomePage.ts"
import { timeZone } from "../../../shared/clock.ts"
import { localeOf, localeSource } from "../../../../Locale.ts"

// `/cart`: the bag at full size. Quantities edit in place and a removal offers Undo; a code applies
// or says why it can't; shipping is estimated from a country before checkout asks for an address.
// The page draws the bag it's handed, which already holds the edits on their way.

export const CartPageMessage = UiSchema.TaggedEnum({
	UpdatedQuantity: { variant: Schema.String, quantity: Schema.Number },
	ClickedRemove: { variant: Schema.String },
	UpdatedCode: { code: Schema.String },
	SubmittedCode: {},
	ClickedRemoveCode: {},
	SucceededPromo: {},
	FailedPromo: { reason: Schema.String },
	PickedCountry: { country: Schema.String },
	PickedDelivery: { delivery: Schema.String },
})

export class ApplyPromo extends Command.Service<ApplyPromo>()("store/ApplyPromo", {
	args: { code: Schema.NullOr(Schema.String) },
	success: CartPageMessage,
	invalidates: () => [CartTag],
}) {
	static readonly layer = this.toLayer(Store.useSync((store) => ({ code }) =>
		(code === null ? store.removePromo : store.applyPromo(code)).pipe(Effect.match({
			onSuccess: () => CartPageMessage.SucceededPromo(),
			onFailure: ({ reason }) => CartPageMessage.FailedPromo({ reason }),
		}))))
}

const wide = "@container (min-width: 900px)"
const styles = stylex.create({
	page: { containerType: "inline-size", inlineSize: "100%", maxInlineSize: 1200, marginInline: "auto", boxSizing: "border-box", paddingInline: { default: space.lg, "@container (min-width: 600px)": 40 }, paddingBlockStart: space.xxl },
	title: { margin: 0, marginBlockEnd: space.xxl, fontSize: { default: 28, [wide]: 34 }, fontWeight: `calc(${weight.semibold} + 50)`, letterSpacing: "-0.03em" },
	layout: { display: "grid", gridTemplateColumns: { default: "minmax(0, 1fr)", [wide]: "minmax(0, 1fr) 380px" }, gap: { default: space.xxl, [wide]: 56 }, alignItems: "start" },
	lines: { display: "grid", gap: space.xl, minInlineSize: 0 },
	card: { display: "grid", gap: space.xl, padding: space.xl, borderRadius: `calc(${corner.card} + 4px)`, backgroundColor: color.panel, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, position: { default: "static", [wide]: "sticky" }, insetBlockStart: 84 },
	subhead: { margin: 0, fontSize: font.base, fontWeight: weight.semibold },
	block: { display: "grid", gap: space.md, paddingBlockEnd: space.xl, borderBlockEndWidth: stroke.hairline, borderBlockEndStyle: "solid", borderBlockEndColor: color.line },
	codeForm: { display: "grid", gap: space.xs },
	codeRow: { display: "flex", gap: space.sm, alignItems: "center" },
	codeError: { margin: 0, color: color.danger, fontSize: font.sm, minBlockSize: 0 },
	grow: { flexGrow: 1, minInlineSize: 0 },
	applied: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: space.md, paddingInline: space.lg, minBlockSize: 40, borderRadius: corner.control, backgroundColor: color.raised, fontSize: font.sm },
	code: { fontFamily: family.mono, fontWeight: weight.semibold },
	problem: { margin: 0, color: color.warning, fontSize: font.sm },
	checkout: { inlineSize: "100%", boxSizing: "border-box", justifyContent: "center" },
	note: { margin: 0, color: color.faint, fontSize: font.xs, textAlign: "center" },
	checkoutOff: { inlineSize: "100%", boxSizing: "border-box", justifyContent: "center", opacity: 0.5, pointerEvents: "none" },
	loading: { display: "grid", gap: space.lg },
	row: { blockSize: 96 },
})

const CartPageModel = Schema.Struct({
	code: Schema.String,
	promoBusy: Schema.Boolean,
	promoError: Schema.NullOr(Schema.String),
	country: Schema.String,
	delivery: Schema.String,
})

export const CartPageNoDeps = Html.component({
	name: "CartPage",
	props: Schema.Struct({ cart: Schema.NullOr(Cart), busy: Schema.Boolean, now: Schema.String }),
	model: CartPageModel,
	message: CartPageMessage,
	events: ShopPageEvents,
	reads: { locale: localeSource },
	restore: (model) => ({ ...model, promoBusy: false }),
}).make({
	init: () => ({ code: "", promoBusy: false, promoError: null, country: "US", delivery: "standard" }),
	update: {
		UpdatedQuantity: ($, { variant, quantity }) => $.emit(ShopPageEvents.RequestedCartEdit({ edit: { _tag: "Set", variant, quantity }, open: false })),
		ClickedRemove: ($, { variant }) => $.emit(ShopPageEvents.RequestedCartEdit({ edit: { _tag: "Remove", variant }, open: false })),
		UpdatedCode: ($, { code }) => $.evolve({ code, promoError: null }),
		SubmittedCode: ($) => {
			if ($.model.promoBusy) return $.model
			if ($.model.code.trim() === "") return $.evolve({ promoError: "Enter a code." })
			return $.evolve({ promoBusy: true, promoError: null }).run(ApplyPromo.make({ code: $.model.code }).pipe(Command.afterRefetch("3 seconds")))
		},
		ClickedRemoveCode: ($) => $.evolve({ promoBusy: true }).run(ApplyPromo.make({ code: null }).pipe(Command.afterRefetch("3 seconds"))),
		SucceededPromo: ($) => $.evolve({ promoBusy: false, code: "" }),
		FailedPromo: ($, { reason }) => $.evolve({ promoBusy: false, promoError: reason }),
		PickedCountry: ($, { country }) => $.evolve({ country, delivery: "standard" }),
		PickedDelivery: ($, { delivery }) => $.evolve({ delivery }),
	},
	view: (h, model) => {
		const cart = h.props.cart
		if (cart === null) {
			return h.div.attrs(sx(styles.page)).children(
				h.h1.attrs(sx(styles.title)).children("Your bag"),
				SkeletonGroup(h, { label: "Loading your bag" }).children(h.div.attrs(sx(styles.loading)).children([0, 1, 2].map((i) => Skeleton(h, { style: styles.row }).key(String(i))))),
			)
		}
		const lines = cart.lines
		if (lines.length === 0) {
			return h.div.attrs(sx(styles.page)).children(
				h.h1.attrs(sx(styles.title)).children("Your bag"),
				EmptyState(h, { headingLevel: 2, title: "Your bag is empty", hint: "Anything you add shows here, and stays until you check out.",
					actions: [h.a.attrs({ href: collectionHref("new"), ...linkButton({ tone: "primary" }) }).children("Shop new arrivals"), h.a.attrs({ href: collectionHref("all"), ...linkButton({}) }).children("Shop all")] }),
			)
		}
		const subtotal = subtotalOf(lines)
		const options = deliveryOptions(model.country, subtotal)
		const delivery = options.find((o) => o.id === model.delivery) ?? options[0]!
		const promo = cart.promo
		const totals = totalsOf(lines, promo !== null && promo.problem === null ? promo : null, delivery, model.country)
		const blocked = lines.some((l) => l.quantity > l.stock)
		const today = localDay(h.props.now, timeZone)
		return h.div.attrs(sx(styles.page)).children(
			h.h1.attrs(sx(styles.title)).children(`Your bag (${itemCount(cart)})`),
			h.div.attrs(sx(styles.layout)).children(
				h.div.attrs({ "aria-busy": h.props.busy ? "true" : "false", ...sx(styles.lines) }).children(
					FreeShipping(h, subtotal),
					BagLines(h, {
						lines,
						onQuantity: (line, quantity) => CartPageMessage.UpdatedQuantity({ variant: line.variant, quantity }),
						onRemove: (line) => CartPageMessage.ClickedRemove({ variant: line.variant }),
					}),
				),
				h.aside.attrs({ "aria-label": "Order summary", ...sx(styles.card) }).children(
					h.div.attrs(sx(styles.block)).children(
						h.h2.attrs({ id: "promo-title", ...sx(styles.subhead) }).children("Discount code"),
						h.div.attrs({ ...sx(liveRegion.quiet), role: "status" }).children(
									!(promo === null) ? [h.div.attrs(sx(styles.applied)).children(
										h.span.children(h.span.attrs(sx(styles.code)).children(promo.code), ` · ${promo.label}`),
										Button(h, { size: "sm", emphasis: "ghost" }).attrs({ "aria-label": `Remove code ${promo.code}` }).on("click", CartPageMessage.ClickedRemoveCode()).children("Remove"),
									),
									promo.problem !== null && h.p.attrs(sx(styles.problem)).children(promo.problem)] : null,
								),
promo === null && h.form.attrs({ novalidate: "", "aria-labelledby": "promo-title", ...sx(styles.codeForm) }).on("submit", CartPageMessage.SubmittedCode(), { preventDefault: true }).children(
									h.div.attrs(sx(styles.codeRow)).children(
										Input(h, { invalid: model.promoError !== null, style: styles.grow }).attrs({
											id: "promo-code", "aria-labelledby": "promo-title", "aria-describedby": model.promoError === null ? undefined : "promo-code-error",
											autocomplete: "off", autocapitalize: "characters", spellcheck: "false", placeholder: "WELCOME10",
										}).value(model.code).on("input", ({ value }) => CartPageMessage.UpdatedCode({ code: value })),
										Button(h, { type: "submit" }).attrs({ "aria-disabled": model.promoBusy ? "true" : undefined }).children(model.promoBusy ? "Applying…" : "Apply"),
									),
									h.p.attrs({ id: "promo-code-error", role: "status", ...sx(styles.codeError) }).children(model.promoError ?? ""),
								),
					),
					h.div.attrs(sx(styles.block)).children(
						h.h2.attrs(sx(styles.subhead)).children("Estimate shipping"),
						FormField(h, { id: "estimate-country", label: "Country" }, (attrs) =>
							Select(h).attrs(attrs).value(model.country).on("change", ({ value }) => CartPageMessage.PickedCountry({ country: value }))
								.children(countries.map((c) => h.option.key(c.code).attrs({ value: c.code }).children(c.name)))),
						RadioGroup(h, {
							id: "estimate-delivery", label: "Delivery", value: delivery.id,
							options: options.map((o) => ({ value: o.id, label: `${o.label} · ${o.price === 0 ? "Free" : money(o.price, localeOf(h, undefined) ?? "en-US")}`, description: `Arrives ${arrival(today, o.days, localeOf(h, undefined) ?? "en-US")}` })),
							onChange: (value) => CartPageMessage.PickedDelivery({ delivery: value }),
						}),
					),
					Summary(h, { totals, code: promo?.problem === null ? promo.code : null, itemCount: itemCount(cart) }),
					blocked
						? h.span.attrs({ "aria-disabled": "true", role: "link", ...linkButton({ tone: "primary", size: "lg", style: styles.checkoutOff }) }).children("Check out")
						: h.a.attrs({ href: href(StoreRoute.Checkout()), ...linkButton({ tone: "primary", size: "lg", style: styles.checkout }) }).children("Check out"),
					h.p.attrs(sx(styles.note)).children(blocked ? "Fix the items marked above to check out." : "Taxes and shipping are final at checkout."),
				),
			),
		)
	},
})

export const CartPage = CartPageNoDeps.pipe(Component.provide(ApplyPromo.layer.pipe(Layer.provide(StoreLive))))
