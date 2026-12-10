import { Component, UiSchema } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Redacted, Schema } from "effect"
import { Button } from "../../Button.ts"
import { formatCount } from "../../domain/Format.ts"
import { Outcome } from "../../domain/Outcome.ts"
import { FormField, Input, Select } from "../../FormControls.ts"
import { SegmentedControl } from "../../SegmentedControl.ts"
import { sx } from "../../Sx.ts"
import { color, corner, elevation, font, leading, space, stroke, tracking, weight, family } from "../../tokens.stylex.ts"
import { FormAlert } from "./AuthFrame.ts"
import { emailProblem, errorOf, formatMoney, isPending, outcomeOf, refusal, requiredProblem } from "./form.ts"
import { PathIcon, minusIcon, plusIcon, tagIcon } from "./Icons.ts"
import { currencyOf, given, localeOf, localeSource } from "../../Locale.ts"

// Checkout for a seat-based plan: the order on one side (plan, period, a seats stepper, a promo
// code, tax and the total due today, then what renews), and billing details on the other.
//
// Card data belongs with your payment provider. With `payment: { kind: "element", mountId }` the
// form leaves an empty box with that id for the provider's hosted fields to mount into, and Pay
// sends no card data at all. `kind: "fields"` draws plain card fields with format checks, for a
// provider whose API takes them or for a design pass; their values travel Redacted. Either way the
// screen never claims a charge went through: the app's answer (`outcome`) says what happened.

export const CheckoutPlan = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	name: Schema.String,
	/** per seat per month, billed monthly */
	monthly: Schema.Number,
	/** per seat per month, billed yearly */
	yearly: Schema.Number,
})
export type CheckoutPlan = typeof CheckoutPlan.Type

export const CheckoutProps = /* @__PURE__ */ Schema.Struct({
	plan: CheckoutPlan,
	period: Schema.Literals(["monthly", "yearly"]),
	currency: Schema.String,
	/** seats to start with, and the bounds: at least the people in the workspace */
	initialSeats: Schema.Number,
	minSeats: Schema.Number,
	maxSeats: Schema.Number,
	/** the tax line, once the app knows the rate for the address; null shows "Calculated from your address" */
	tax: Schema.NullOr(Schema.Struct({ label: Schema.String, rate: Schema.Number })),
	/** a promo code the app accepted */
	promo: Schema.NullOr(Schema.Struct({ code: Schema.String, percentOff: Schema.Number, label: Schema.String })),
	payment: Schema.Union([
		Schema.TaggedStruct("element", { mountId: Schema.String }),
		Schema.TaggedStruct("fields", {}),
	]),
	email: Schema.String,
	countries: Schema.Array(Schema.Struct({ value: Schema.String, label: Schema.String })),
	/** this month, "2026-12", for checking a card's expiry without reading the clock in the view */
	thisMonth: Schema.String,
	/** the app's answer: request `promo` or `pay` */
	outcome: Schema.optional(Schema.NullOr(Outcome)),
	locale: Schema.optional(Schema.String),
})
export type CheckoutProps = typeof CheckoutProps.Type

export const CheckoutModel = /* @__PURE__ */ Schema.Struct({
	seats: Schema.Number,
	seatsText: Schema.String,
	promo: Schema.String,
	promoOpen: Schema.Boolean,
	name: Schema.String,
	email: Schema.NullOr(Schema.String),
	number: Schema.String,
	expiry: Schema.String,
	cvc: Schema.String,
	country: Schema.NullOr(Schema.String),
	postal: Schema.String,
	tried: Schema.Boolean,
})
export type CheckoutModel = typeof CheckoutModel.Type

const Field = /* @__PURE__ */ Schema.Literals(["name", "email", "number", "expiry", "cvc", "postal"])

export const CheckoutMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	ClickedSeatsDown: {},
	ClickedSeatsUp: {},
	UpdatedSeats: { text: Schema.String },
	BlurredSeats: {},
	PickedPeriod: { period: Schema.String },
	ClickedAddPromo: {},
	UpdatedPromo: { code: Schema.String },
	SubmittedPromo: {},
	ClickedRemovePromo: {},
	UpdatedField: { field: Field, value: Schema.String },
	UpdatedSecret: { field: Schema.Literals(["number", "cvc"]), value: Schema.Redacted(Schema.String) },
	PickedCountry: { country: Schema.String },
	SubmittedForm: {},
})

export const CheckoutEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	RequestedPeriod: { period: Schema.Literals(["monthly", "yearly"]) },
	RequestedPromo: { code: Schema.String },
	RequestedRemovePromo: {},
	/** pay; `card` is absent when the provider's element holds the card */
	RequestedPay: {
		seats: Schema.Number,
		period: Schema.Literals(["monthly", "yearly"]),
		email: Schema.String,
		name: Schema.String,
		country: Schema.String,
		postal: Schema.String,
		card: Schema.optional(Schema.Struct({ number: Schema.Redacted(Schema.String), expiry: Schema.String, cvc: Schema.Redacted(Schema.String) })),
	},
})

/** "4242424242424242" → "4242 4242 4242 4242", at most 19 digits. */
export const formatCardNumber = (text: string) => text.replaceAll(/\D/gu, "").slice(0, 19).replaceAll(/(\d{4})(?=\d)/gu, "$1 ")

/** The Luhn check every card number passes. */
export const luhn = (digits: string) => {
	let sum = 0
	for (let i = 0; i < digits.length; i++) {
		let d = Number(digits[digits.length - 1 - i])
		if (i % 2 === 1) d = d * 2 > 9 ? d * 2 - 9 : d * 2
		sum += d
	}
	return digits.length >= 12 && sum % 10 === 0
}

/** "1", "12", "128" → "1", "12 / ", "12 / 8": the slash arrives on its own. */
export const formatExpiry = (text: string, previous: string) => {
	const digits = text.replaceAll(/\D/gu, "").slice(0, 4)
	// deleting the slash deletes the month's last digit with it
	if (previous.endsWith(" / ") && text.length < previous.length) return digits.slice(0, 1)
	if (digits.length === 1 && Number(digits) > 1) return `0${digits} / `
	return digits.length >= 2 ? `${digits.slice(0, 2)} / ${digits.slice(2)}` : digits
}

/** Order totals in major units. */
export const checkoutTotals = (props: Pick<CheckoutProps, "plan" | "period" | "tax" | "promo">, seats: number) => {
	const yearly = props.period === "yearly"
	const perSeat = yearly ? props.plan.yearly : props.plan.monthly
	const months = yearly ? 12 : 1
	const subtotal = perSeat * seats * months
	const discount = props.promo === null ? 0 : Math.round(subtotal * props.promo.percentOff) / 100
	const taxable = subtotal - discount
	const tax = props.tax === null ? 0 : Math.round(taxable * props.tax.rate * 100) / 100
	return { perSeat, months, subtotal, discount, tax, total: taxable + tax }
}

const problemsOf = (model: CheckoutModel, props: CheckoutProps) => {
	const card = props.payment._tag === "fields"
	const digits = model.number.replaceAll(/\D/gu, "")
	const [mm, yy] = model.expiry.split(" / ")
	const month = Number(mm)
	const year = 2000 + Number(yy)
	const [nowYear, nowMonth] = props.thisMonth.split("-").map(Number)
	const expired = yy !== undefined && yy.length === 2 && (year < (nowYear ?? 0) || (year === nowYear && month < (nowMonth ?? 0)))
	return {
		email: emailProblem(model.email ?? props.email),
		name: requiredProblem(model.name, "Enter the name on the card."),
		number: !card ? undefined : digits === "" ? "Enter the card number." : luhn(digits) ? undefined : "This card number isn’t valid. Check the digits.",
		expiry: !card ? undefined
			: model.expiry === "" ? "Enter the expiry date."
				: !(month >= 1 && month <= 12) || yy === undefined || yy.length !== 2 ? "Use MM / YY."
					: expired ? "This card has expired." : undefined,
		cvc: !card ? undefined : /^\d{3,4}$/u.test(model.cvc) ? undefined : "Enter the 3 or 4 digits on the back.",
		postal: requiredProblem(model.postal, "Enter your postal code."),
	}
}

// the order the fields appear in, so a failed submit lands on the first one on screen
const order = ["email", "number", "expiry", "cvc", "name", "postal"] as const
const refs = {
	email: Html.ref("Checkout.email", "input"),
	name: Html.ref("Checkout.name", "input"),
	number: Html.ref("Checkout.number", "input"),
	expiry: Html.ref("Checkout.expiry", "input"),
	cvc: Html.ref("Checkout.cvc", "input"),
	postal: Html.ref("Checkout.postal", "input"),
}
const PromoInput = /* @__PURE__ */ Html.ref("Checkout.promo", "input")
const silent = () => Component.noop

const clampSeats = (n: number, props: CheckoutProps) => Math.min(props.maxSeats, Math.max(props.minSeats, Math.round(n)))

const styles = stylex.create({
	root: { containerType: "inline-size", boxSizing: "border-box", inlineSize: "100%", color: color.fg, fontFamily: family.sans },
	layout: {
		display: "grid",
		gap: { default: space.xxl, "@container (min-width: 880px)": 48 },
		gridTemplateColumns: { default: "minmax(0, 1fr)", "@container (min-width: 880px)": "minmax(0, 1.25fr) minmax(0, 1fr)" },
		alignItems: "start",
		maxWidth: 1080,
		marginInline: "auto",
		paddingInline: { default: space.xl, "@container (min-width: 720px)": 32 },
		paddingBlock: { default: space.xxl, "@container (min-width: 720px)": 48 },
	},
	form: { display: "grid", gap: space.xxl, minWidth: 0, order: { default: 2, "@container (min-width: 880px)": 1 } },
	title: { margin: 0, fontSize: font.xxl, fontWeight: weight.semibold, letterSpacing: tracking.display },
	fieldset: { display: "grid", gap: space.lg, margin: 0, padding: 0, borderWidth: 0, minWidth: 0 },
	legend: { padding: 0, marginBottom: space.md, fontSize: font.lg, fontWeight: weight.semibold, letterSpacing: tracking.title },
	pair: { display: "grid", gap: space.lg, alignItems: "start", gridTemplateColumns: { default: "minmax(0, 1fr)", "@container (min-width: 480px)": "repeat(2, minmax(0, 1fr))" } },
	cardBox: {
		display: "grid",
		gap: space.lg,
		padding: space.xl,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.card,
		backgroundColor: color.panel,
	},
	element: {
		minHeight: 132,
		padding: space.xl,
		borderWidth: stroke.hairline,
		borderStyle: "dashed",
		borderColor: color.lineStrong,
		borderRadius: corner.card,
		backgroundColor: color.panel,
	},
	elementHint: { margin: 0, fontSize: font.sm, color: color.muted },
	mono: { fontVariantNumeric: "tabular-nums", letterSpacing: tracking.label },
	summary: {
		display: "grid",
		gap: space.lg,
		padding: space.xxl,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: `calc(${corner.card} + 4px)`,
		backgroundColor: color.panel,
		boxShadow: elevation.card,
		position: { default: "static", "@container (min-width: 880px)": "sticky" },
		top: space.xxl,
		order: { default: 1, "@container (min-width: 880px)": 2 },
		minWidth: 0,
	},
	summaryTitle: { margin: 0, fontSize: font.base, fontWeight: weight.semibold, color: color.muted },
	planRow: { display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: space.md },
	planName: { margin: 0, fontSize: font.xl, fontWeight: weight.semibold, letterSpacing: tracking.display },
	stepRow: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.md, flexWrap: "wrap" },
	stepLabel: { display: "grid", gap: space.xxs },
	stepHint: { fontSize: font.sm, color: color.muted },
	stepper: { display: "inline-flex", alignItems: "center", gap: 0 },
	stepButton: { borderRadius: 0, ":first-child": { borderStartStartRadius: corner.control, borderEndStartRadius: corner.control }, ":last-child": { borderStartEndRadius: corner.control, borderEndEndRadius: corner.control } },
	seats: { width: 64, textAlign: "center", borderRadius: 0, marginInline: -1, fontVariantNumeric: "tabular-nums", appearance: "textfield" },
	lines: { display: "grid", gap: space.sm, margin: 0, paddingTop: space.lg, borderTopWidth: stroke.hairline, borderTopStyle: "solid", borderTopColor: color.line, fontSize: font.sm },
	line: { display: "flex", justifyContent: "space-between", gap: space.md, color: color.muted },
	lineValue: { color: color.fg, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap", margin: 0 },
	discount: { color: color.success },
	total: { display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: space.md, paddingTop: space.lg, borderTopWidth: stroke.hairline, borderTopStyle: "solid", borderTopColor: color.line },
	totalLabel: { fontWeight: weight.semibold },
	totalValue: { fontSize: font.xl, fontWeight: `calc(${weight.semibold} + 50)`, letterSpacing: tracking.display, fontVariantNumeric: "tabular-nums" },
	renew: { margin: 0, fontSize: font.sm, color: color.muted, lineHeight: leading.body },
	promoRow: { display: "grid", gridTemplateColumns: "minmax(0, 1fr) auto", gap: space.sm },
	promoApplied: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.md, fontSize: font.sm },
	promoTag: { display: "inline-flex", alignItems: "center", gap: space.xs, color: color.success, fontWeight: weight.medium, minWidth: 0, overflowWrap: "anywhere" },
	linkish: { justifySelf: "start", paddingInline: 0 },
	pay: { inlineSize: "100%" },
	fine: { margin: 0, fontSize: font.xs, lineHeight: leading.prose, color: color.muted, textAlign: "center" },
})

export const Checkout = /* @__PURE__ */ Html.component({
	name: "Checkout",
	props: CheckoutProps,
	model: CheckoutModel,
	message: CheckoutMessage,
	events: CheckoutEvents,
	reads: { locale: localeSource },
	restore: (model) => ({ ...model, number: "", cvc: "", tried: false }),
}).make({
	init: ($) => ({
		seats: clampSeats($.props.initialSeats, $.props),
		seatsText: String(clampSeats($.props.initialSeats, $.props)),
		promo: "",
		promoOpen: false,
		name: "",
		email: null,
		number: "",
		expiry: "",
		cvc: "",
		country: null,
		postal: "",
		tried: false,
	}),
	update: {
		ClickedSeatsDown: ($) => {
			const seats = clampSeats($.model.seats - 1, $.props)
			return $.evolve({ seats, seatsText: String(seats) })
		},
		ClickedSeatsUp: ($) => {
			const seats = clampSeats($.model.seats + 1, $.props)
			return $.evolve({ seats, seatsText: String(seats) })
		},
		// the total follows a typed number at once; a number out of bounds settles on blur
		UpdatedSeats: ($, { text }) => {
			const n = Number(text.replaceAll(/\D/gu, ""))
			return $.evolve({ seatsText: text.replaceAll(/\D/gu, "").slice(0, 4), seats: text.trim() === "" || !Number.isFinite(n) ? $.model.seats : clampSeats(n, $.props) })
		},
		BlurredSeats: ($) => $.evolve({ seatsText: String($.model.seats) }),
		PickedPeriod: ($, { period }) =>
			period === $.props.period ? $.model : $.emit(CheckoutEvents.RequestedPeriod({ period: period === "monthly" ? "monthly" : "yearly" })),
		ClickedAddPromo: ($) => $.evolve({ promoOpen: true }).run(HtmlCommand.focus(PromoInput, silent)),
		UpdatedPromo: ($, { code }) => $.evolve({ promo: code.toUpperCase() }),
		SubmittedPromo: ($) =>
			$.model.promo.trim() === "" || isPending($.props.outcome) ? $.model : $.emit(CheckoutEvents.RequestedPromo({ code: $.model.promo.trim() })),
		ClickedRemovePromo: ($) => $.evolve({ promo: "", promoOpen: false }).emit(CheckoutEvents.RequestedRemovePromo()),
		UpdatedField: ($, { field, value }) =>
			field === "expiry" ? $.evolve({ expiry: formatExpiry(value, $.model.expiry) })
				: field === "email" ? $.evolve({ email: value })
					: field === "name" ? $.evolve({ name: value })
						: field === "postal" ? $.evolve({ postal: value.toUpperCase() })
							: $.model,
		UpdatedSecret: ($, { field, value }) =>
			field === "number"
				? $.evolve({ number: formatCardNumber(Redacted.value(value)) })
				: $.evolve({ cvc: Redacted.value(value).replaceAll(/\D/gu, "").slice(0, 4) }),
		PickedCountry: ($, { country }) => $.evolve({ country }),
		SubmittedForm: ($) => {
			if (isPending($.props.outcome)) return $.model
			const found = problemsOf($.model, $.props)
			const first = order.find((key) => found[key] !== undefined)
			if (first !== undefined) return $.evolve({ tried: true }).run(HtmlCommand.focus(refs[first], silent))
			const { model, props } = $
			return $.evolve({ tried: true }).emit(
				CheckoutEvents.RequestedPay({
					seats: model.seats,
					period: props.period,
					email: (model.email ?? props.email).trim(),
					name: model.name.trim(),
					country: model.country ?? props.countries[0]?.value ?? "",
					postal: model.postal.trim(),
					...(props.payment._tag === "fields"
						? { card: { number: Redacted.make(model.number.replaceAll(/\D/gu, "")), expiry: model.expiry.replaceAll(" ", ""), cvc: Redacted.make(model.cvc) } }
						: {}),
				}),
			)
		},
	},
	view: (h, model) => {
		const props = h.props
		const totals = checkoutTotals(props, model.seats)
		const money = (n: number) => formatMoney(n, currencyOf(h, props.currency), given("locale", localeOf(h, props.locale)))
		const found = model.tried ? problemsOf(model, props) : { email: undefined, name: undefined, number: undefined, expiry: undefined, cvc: undefined, postal: undefined }
		const pay = outcomeOf(props.outcome, "pay")
		const promo = outcomeOf(props.outcome, "promo")
		const paying = isPending(pay)
		const yearly = props.period === "yearly"
		const country = model.country ?? props.countries[0]?.value ?? ""
		const text = (field: "name" | "email" | "postal" | "expiry", label: string, attrs: Record<string, string>, value: string, problem: string | undefined) =>
			FormField(h, { id: `checkout-${field}`, label, ...errorOf(problem) }, (field_) =>
				Input(h, { invalid: problem !== undefined })
					.ref(refs[field])
					.attrs({ ...field_, ...attrs })
					.value(value)
					.on("input", ({ value }) => CheckoutMessage.UpdatedField({ field, value })),
			)
		return h.div.attrs(sx(styles.root)).children(
			h.div.attrs(sx(styles.layout)).children(
				h.form
					.attrs({ novalidate: "", "aria-labelledby": "checkout-title", ...sx(styles.form) })
					.on("submit", CheckoutMessage.SubmittedForm())
					.children(
						h.h1.attrs({ id: "checkout-title", ...sx(styles.title) }).children("Checkout"),
						h.fieldset.attrs(sx(styles.fieldset)).children(
							h.legend.attrs(sx(styles.legend)).children("Contact"),
							text("email", "Billing email", { type: "email", name: "email", autocomplete: "email", spellcheck: "false" }, model.email ?? props.email, found.email),
						),
						h.fieldset.attrs(sx(styles.fieldset)).children(
							h.legend.attrs(sx(styles.legend)).children("Payment"),
							props.payment._tag === "element"
								? h.div.attrs({ id: props.payment.mountId, ...sx(styles.element) }).children(
										h.p.attrs(sx(styles.elementHint)).children("Your payment provider’s card fields load here."),
									)
								: h.div.attrs(sx(styles.cardBox)).children(
										FormField(h, { id: "checkout-number", label: "Card number", ...errorOf(found.number) }, (attrs) =>
											Input(h, { invalid: found.number !== undefined, style: styles.mono })
												.ref(refs.number)
												.attrs({ ...attrs, name: "cardnumber", inputmode: "numeric", autocomplete: "cc-number", placeholder: "1234 1234 1234 1234", maxlength: "23" })
												.value(model.number)
												.on("input", ({ value }) => CheckoutMessage.UpdatedSecret({ field: "number", value: Redacted.make(value) })),
										),
										h.div.attrs(sx(styles.pair)).children(
											text("expiry", "Expiry", { name: "cc-exp", inputmode: "numeric", autocomplete: "cc-exp", placeholder: "MM / YY", maxlength: "7" }, model.expiry, found.expiry),
											FormField(h, { id: "checkout-cvc", label: "Security code", ...errorOf(found.cvc) }, (attrs) =>
												Input(h, { invalid: found.cvc !== undefined, style: styles.mono })
													.ref(refs.cvc)
													.attrs({ ...attrs, name: "cvc", inputmode: "numeric", autocomplete: "cc-csc", placeholder: "CVC", maxlength: "4" })
													.value(model.cvc)
													.on("input", ({ value }) => CheckoutMessage.UpdatedSecret({ field: "cvc", value: Redacted.make(value) })),
											),
										),
									),
							text("name", "Name on card", { name: "ccname", autocomplete: "cc-name" }, model.name, found.name),
							h.div.attrs(sx(styles.pair)).children(
								FormField(h, { id: "checkout-country", label: "Country" }, (attrs) =>
									Select(h)
										.attrs({ ...attrs, name: "country", autocomplete: "country" })
										.on("change", ({ value }) => CheckoutMessage.PickedCountry({ country: value }))
										.children(props.countries.map((c) => h.option.key(c.value).attrs({ value: c.value, selected: c.value === country ? "" : undefined }).children(c.label))),
								),
								text("postal", "Postal code", { name: "postal-code", autocomplete: "postal-code" }, model.postal, found.postal),
							),
						),
						pay?._tag === "Refused" && FormAlert(h, { tone: "danger", text: pay.reason }),
						Button(h, { tone: "primary", size: "lg", type: "submit", style: styles.pay })
							.attr("aria-disabled", paying ? "true" : undefined)
							.children(paying ? "Confirming payment…" : `Pay ${money(totals.total)}`),
						h.p.attrs(sx(styles.fine)).children(
							yearly ? "Renews every year. " : "Renews every month. ",
							"Cancel anytime from Billing. Seats you add later are prorated.",
						),
					),
				h.aside.attrs({ "aria-labelledby": "checkout-summary", ...sx(styles.summary) }).children(
					h.h2.attrs({ id: "checkout-summary", ...sx(styles.summaryTitle) }).children("Order summary"),
					h.div.attrs(sx(styles.planRow)).children(h.p.attrs(sx(styles.planName)).children(`${props.plan.name} plan`)),
					SegmentedControl(h, {
						label: "Billing period",
						value: props.period,
						options: [{ value: "monthly", label: "Monthly" }, { value: "yearly", label: "Yearly" }],
						fullWidth: true,
						onChange: (period) => CheckoutMessage.PickedPeriod({ period }),
					}),
					h.div.attrs(sx(styles.stepRow)).children(
						h.div.attrs(sx(styles.stepLabel)).children(
							h.label.attrs({ for: "checkout-seats" }).children("Seats"),
							h.span.attrs(sx(styles.stepHint)).children(`${money(totals.perSeat)} per seat / month`),
						),
						h.div.attrs({ role: "group", "aria-label": "Seats", ...sx(styles.stepper) }).children(
							Button(h, { iconOnly: true, style: styles.stepButton })
								.attr("aria-label", "Remove a seat")
								.disabled(model.seats <= props.minSeats)
								.on("click", CheckoutMessage.ClickedSeatsDown())
								.children(PathIcon(h, minusIcon, 14)),
							Input(h, { style: styles.seats })
								.attrs({ id: "checkout-seats", inputmode: "numeric", "aria-describedby": "checkout-seats-hint" })
								.value(model.seatsText)
								.on("input", ({ value }) => CheckoutMessage.UpdatedSeats({ text: value }))
								.on("blur", () => CheckoutMessage.BlurredSeats()),
							Button(h, { iconOnly: true, style: styles.stepButton })
								.attr("aria-label", "Add a seat")
								.disabled(model.seats >= props.maxSeats)
								.on("click", CheckoutMessage.ClickedSeatsUp())
								.children(PathIcon(h, plusIcon, 14)),
						),
					),
					h.span.attrs({ id: "checkout-seats-hint", ...sx(styles.stepHint) }).children(
						props.minSeats > 1 ? `At least ${formatCount(props.minSeats, "seat")}: one for each person in the workspace.` : `Up to ${formatCount(props.maxSeats, "seat")}.`,
					),
					props.promo === null
						? model.promoOpen
							? h.form.attrs({ novalidate: "", "aria-label": "Promo code" }).on("submit", CheckoutMessage.SubmittedPromo()).children(
									FormField(h, { id: "checkout-promo", label: "Promo code", ...errorOf(promo?._tag === "Refused" ? promo.reason : undefined) }, (attrs) =>
										h.div.attrs(sx(styles.promoRow)).children(
											Input(h, { invalid: promo?._tag === "Refused" })
												.ref(PromoInput)
												.attrs({ ...attrs, name: "promo", autocomplete: "off", spellcheck: "false", autocapitalize: "characters" })
												.value(model.promo)
												.on("input", ({ value }) => CheckoutMessage.UpdatedPromo({ code: value })),
											Button(h, { type: "submit" }).attr("aria-disabled", isPending(promo) ? "true" : undefined).children(isPending(promo) ? "Checking…" : "Apply"),
										),
									),
								)
							: Button(h, { emphasis: "ghost", size: "sm", style: styles.linkish }).on("click", CheckoutMessage.ClickedAddPromo()).children(PathIcon(h, tagIcon, 14), "Add a promo code")
						: h.div.attrs(sx(styles.promoApplied)).children(
								h.span.attrs(sx(styles.promoTag)).children(PathIcon(h, tagIcon, 14), `${props.promo.code} · ${props.promo.label}`),
								Button(h, { emphasis: "ghost", size: "sm" }).attr("aria-label", `Remove promo code ${props.promo.code}`).on("click", CheckoutMessage.ClickedRemovePromo()).children("Remove"),
							),
					h.dl.attrs(sx(styles.lines)).children(
						h.div.attrs(sx(styles.line)).children(
							h.dt.children(`${formatCount(model.seats, "seat")} × ${money(totals.perSeat)}${yearly ? " × 12 months" : ""}`),
							h.dd.attrs(sx(styles.lineValue)).children(money(totals.subtotal)),
						),
						props.promo !== null && h.div.attrs(sx(styles.line, styles.discount)).children(
							h.dt.children(`Discount (${props.promo.percentOff}%)`),
							h.dd.attrs(sx(styles.lineValue, styles.discount)).children(`−${money(totals.discount)}`),
						),
						h.div.attrs(sx(styles.line)).children(
							h.dt.children(props.tax === null ? "Tax" : `${props.tax.label} (${Math.round(props.tax.rate * 1000) / 10}%)`),
							h.dd.attrs(sx(styles.lineValue)).children(props.tax === null ? "From your address" : money(totals.tax)),
						),
					),
					h.div.attrs({ "aria-live": "polite", ...sx(styles.total) }).children(
						h.span.attrs(sx(styles.totalLabel)).children("Due today"),
						h.span.attrs(sx(styles.totalValue)).children(money(totals.total)),
					),
					h.p.attrs(sx(styles.renew)).children(
						yearly
							? `Then ${money(totals.total)} every year, until you cancel.`
							: `Then ${money(totals.total)} every month, until you cancel.`,
					),
				),
			),
		)
	},
})
