import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Button } from "../../../../native/Button.ts"
import { Chip } from "../../../../native/Chip.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { RadioGroup } from "../../../../native/RadioGroup.ts"
import { Switch } from "../../../../native/Switch.ts"
import { TextField } from "../../../../native/TextField.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { type AddressField, addressProblems, arrival, count, countryName, countryOf, deliveryOptions, emailProblem, emptyAddress, itemCount, money, normalizePostal, totalsOf } from "../../domain/Shop.ts"
import { Address } from "../../domain/Store.ts"
import { GetCart } from "../../queries/GetCart.ts"
import { ListAddresses } from "../../queries/ListAddresses.ts"
import { StoreRoute } from "../../routes.ts"
import { shopper } from "../../services/seed.ts"
import { ReloadStore } from "../../queries/ReloadStore.ts"
import { PlaceOrderCommand } from "../../writes.ts"

// Checkout on a phone, on one screen: the email for the receipt, where it ships (the saved address
// to start), how fast, and the total. Place order checks every field first and says what's missing
// beside it; placed, the confirmation takes this screen's place, so Back doesn't return to it.

const CheckoutMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	ChangedEmail: { value: Schema.String },
	ChangedAddress: { field: Schema.String, value: Schema.String },
	PickedSavedAddress: { id: Schema.String },
	PickedDelivery: { id: Schema.String },
	ToggledMarketing: { on: Schema.Boolean },
	PressedPlace: {},
	SucceededPlace: { id: Schema.String },
	FailedPlace: { reason: Schema.String },
})

const CheckoutModel = Schema.Struct({
	email: Schema.String,
	/** null until the shopper edits it: the saved default stands in */
	address: Schema.NullOr(Address),
	delivery: Schema.String,
	marketing: Schema.Boolean,
	/** shown once Place order is pressed, then kept current as the fields change */
	checked: Schema.Boolean,
	busy: Schema.Boolean,
	problem: Schema.NullOr(Schema.String),
})

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	content: { padding: t.space.xl, gap: t.space.xl, paddingBottom: t.space.xxl * 2 },
	section: { gap: t.space.md },
	chips: { flexDirection: "row", flexWrap: "wrap", gap: t.space.sm },
	heading: { ...t.type.section, color: t.color.fg },
	meta: { ...t.type.meta, color: t.color.muted },
	row: { flexDirection: "row", justifyContent: "space-between" },
	label: { ...t.type.body, color: t.color.muted },
	value: { ...t.type.body, color: t.color.fg, fontVariant: ["tabular-nums"] },
	totalLabel: { ...t.type.section, color: t.color.fg },
	totalValue: { ...t.type.section, color: t.color.fg, fontVariant: ["tabular-nums"] },
	error: { ...t.type.meta, color: t.color.danger },
} as const))

/** The address's fields, named as its country names them: State and ZIP code in the US. */
const fieldsFor = (country: string): ReadonlyArray<{ readonly key: AddressField; readonly label: string; readonly optional?: boolean }> => {
	const rules = countryOf(country)
	return [
		{ key: "name", label: "Full name" },
		{ key: "line1", label: "Address" },
		{ key: "city", label: "City" },
		...(rules.region === null ? [] : [{ key: "region" as const, label: rules.region.label }]),
		...(rules.postal === null ? [] : [{ key: "postal" as const, label: rules.postal.label }]),
		{ key: "phone", label: "Phone", optional: true },
	]
}

export const Checkout = Native.component({
	name: "Checkout",
	props: Schema.Struct({ now: Schema.String }),
	model: CheckoutModel,
	message: CheckoutMessage,
	reads: { theme: themeSource },
	queries: {
		cart: { query: GetCart, args: () => ({}) },
		addresses: { query: ListAddresses, args: () => ({}) },
	},
}).make({
	init: () => ({ email: shopper.email, address: null, delivery: "standard", marketing: false, checked: false, busy: false, problem: null }),
	update: {
		PressedRetry: ($) => $.run(ReloadStore.make()),
		ChangedEmail: ($, { value }) => $.evolve({ email: value }),
		// a saved address fills the form, and delivery starts again from standard, as in the browser
		PickedSavedAddress: ($, { id }) => {
			const saved = AsyncResult.getOrElse($.queries.addresses, () => []).find((a) => a.id === id)
			return saved === undefined ? $.model : $.evolve({ address: saved.address, delivery: "standard" })
		},
		ChangedAddress: ($, { field, value }) => {
			const saved = AsyncResult.getOrElse($.queries.addresses, () => []).find((a) => a.isDefault)?.address ?? emptyAddress()
			return $.evolve({ address: (a) => ({ ...(a ?? saved), [field]: value }) })
		},
		PickedDelivery: ($, { id }) => $.evolve({ delivery: id }),
		ToggledMarketing: ($, { on }) => $.evolve({ marketing: on }),
		PressedPlace: ($) => {
			if ($.model.busy) return $.model
			const saved = AsyncResult.getOrElse($.queries.addresses, () => []).find((a) => a.isDefault)?.address ?? emptyAddress()
			const address = $.model.address ?? saved
			if (emailProblem($.model.email) !== undefined || Object.keys(addressProblems(address)).length > 0) return $.evolve({ checked: true })
			return $.evolve({ checked: true, busy: true, problem: null }).run(
				PlaceOrderCommand.make({ order: { email: $.model.email.trim(), address: { ...address, postal: normalizePostal(address.country, address.postal) }, delivery: $.model.delivery, marketing: $.model.marketing } }).pipe(Command.match({
					onSuccess: (order) => CheckoutMessage.SucceededPlace({ id: order.id }),
					onFailure: (e) => CheckoutMessage.FailedPlace({ reason: e.reason }),
				})),
			)
		},
		SucceededPlace: ($, { id }) => $.evolve({ busy: false }).run(Router.replace(StoreRoute, StoreRoute.Confirmation({ params: { id } })).pipe(Command.asNoop)),
		FailedPlace: ($, { reason }) => $.evolve({ busy: false, problem: reason }),
	},
	view: (h, model) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const loaded = AsyncResult.all([h.queries.cart, h.queries.addresses])
		if (!AsyncResult.isSuccess(loaded)) return h.view.style(s.screen).children(QueryView(h, loaded, { label: "Loading checkout", fill: true, retry: CheckoutMessage.PressedRetry(), ready: () => null }))
		const cart = AsyncResult.getOrElse(h.queries.cart, () => ({ lines: [], promo: null }))
		if (cart.lines.length === 0) return h.view.style(s.screen).children(EmptyState(h, { title: "Your bag is empty", hint: "Add something to check out." }))
		const saved = AsyncResult.getOrElse(h.queries.addresses, () => [])
		const address = model.address ?? saved.find((a) => a.isDefault)?.address ?? emptyAddress()
		const problems = model.checked ? addressProblems(address) : {}
		const emailError = model.checked ? emailProblem(model.email) : undefined
		const subtotal = cart.lines.reduce((sum, l) => sum + l.price * l.quantity, 0)
		const options = deliveryOptions(address.country, subtotal)
		const delivery = options.find((o) => o.id === model.delivery) ?? options[0] ?? null
		const promo = cart.promo !== null && cart.promo.problem === null ? cart.promo : null
		const totals = totalsOf(cart.lines, promo, delivery, address.country)
		const today = h.props.now.slice(0, 10)
		const amount = (label: string, value: string) => h.view.key(label).style(s.row).prop("accessible", true).prop("accessibilityLabel", `${label}, ${value}`).children(h.text.style(s.label).children(label), h.text.style(s.value).children(value))
		return h.scroll.style(s.screen).contentContainerStyle(s.content).children(
			h.view.style(s.section).children(
				h.text.style(s.heading).prop("role", "heading").children("Contact"),
				TextField(h, { key: "email", label: "Email", value: model.email, keyboard: "email-address", autoCapitalize: "none", onChange: (value) => CheckoutMessage.ChangedEmail({ value }), testID: "checkout-email", ...(emailError === undefined ? {} : { error: emailError }) }),
				Switch(h, { checked: model.marketing, label: "Email me about new arrivals", onToggle: (on) => CheckoutMessage.ToggledMarketing({ on }) }),
			),
			h.view.style(s.section).children(
				h.text.style(s.heading).prop("role", "heading").children("Shipping"),
				saved.length > 1 && h.view.style(s.chips).prop("role", "radiogroup").prop("accessibilityLabel", "Saved addresses").children(
					saved.map((a) => h.view.key(a.id).children(Chip(h, {
						label: a.label, selected: JSON.stringify(a.address) === JSON.stringify(address),
						onPress: CheckoutMessage.PickedSavedAddress({ id: a.id }), testID: `checkout-saved-${a.id}`,
					}))),
				),
				h.text.style(s.meta).children(`Ships to ${countryName(address.country)}`),
				...fieldsFor(address.country).map((f) =>
					TextField(h, {
						key: f.key,
						label: f.label,
						value: address[f.key],
						onChange: (value) => CheckoutMessage.ChangedAddress({ field: f.key, value }),
						returnKey: "next",
						testID: `checkout-${f.key}`,
						...(f.optional === true ? { optional: true } : {}),
						...(problems[f.key] === undefined ? {} : { error: problems[f.key]! }),
					})),
			),
			h.view.style(s.section).children(
				RadioGroup(h, {
					key: "delivery",
					label: "Delivery",
					value: delivery?.id ?? null,
					options: options.map((o) => ({ value: o.id, label: `${o.label} · ${o.price === 0 || promo?.kind === "shipping" ? "Free" : money(o.price)}`, description: `Arrives ${arrival(today, o.days)}` })),
					onChange: (id) => CheckoutMessage.PickedDelivery({ id }),
				}),
			),
			h.view.style(s.section).children(
				h.text.style(s.heading).prop("role", "heading").children("Summary"),
				h.text.style(s.meta).children(count(itemCount(cart), "item")),
				amount("Subtotal", money(totals.subtotal)),
				totals.discount > 0 && amount(`Discount${promo === null ? "" : ` (${promo.code})`}`, `−${money(totals.discount)}`),
				amount("Shipping", totals.shipping === null ? "—" : totals.shipping === 0 ? "Free" : money(totals.shipping)),
				totals.tax !== null && amount(totals.taxIncluded ? "Includes tax" : "Tax", money(totals.tax)),
				h.view.style(s.row).prop("accessible", true).prop("accessibilityLabel", `Total, ${money(totals.total)}`).children(
					h.text.style(s.totalLabel).children("Total"),
					h.text.style(s.totalValue).children(money(totals.total)),
				),
			),
			model.problem !== null && h.text.style(s.error).prop("role", "alert").children(model.problem),
			Button(h, { label: `Place order · ${money(totals.total)}`, tone: "accent", busy: model.busy, busyLabel: "Placing order…", onPress: CheckoutMessage.PressedPlace(), testID: "checkout-place" }),
		)
	},
})
