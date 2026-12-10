import { Command, Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Option, Schema } from "effect"
import { Button } from "../../../../src/Button.ts"
import { FormField, Input, Select } from "../../../../src/FormControls.ts"
import { fieldId, focusField, make } from "../../../../src/forms/Form.ts"
import { ErrorSummary, FieldGrid, FormActions, fullRow } from "../../../../src/forms/FormLayout.ts"
import { sx, liveRegion } from "../../../../src/Sx.ts"
import { color, corner, font, space, tracking } from "../../../../src/tokens.stylex.ts"
import { countries, type Country, countryOf } from "./countries.ts"

// A billing address whose fields follow the country: a ZIP code and a state for the United States,
// a postcode and an optional county for the United Kingdom, the postal code first for Japan. The
// field checks say what's missing; one check on the whole address knows each country's postal
// format and lands on the postal code.

// "ZIP code" keeps its capitals; "Postcode" doesn't
const noun = (label: string) => (/^[A-Z]{2}/u.test(label) ? label : label.toLowerCase())

const Address = make(
	Schema.Struct({
		name: Schema.Trim.check(Schema.isNonEmpty({ message: "Enter the name on the account" })).annotate({ title: "Full name" }),
		company: Schema.optionalKey(Schema.String).annotate({ title: "Company" }),
		country: Schema.String.check(Schema.isNonEmpty({ message: "Choose a country" })).annotate({ title: "Country" }),
		line1: Schema.Trim.check(Schema.isNonEmpty({ message: "Enter the street address" })).annotate({ title: "Street address" }),
		line2: Schema.optionalKey(Schema.String),
		city: Schema.Trim.check(Schema.isNonEmpty({ message: "Enter a city or town" })).annotate({ title: "City" }),
		region: Schema.optionalKey(Schema.String).annotate({ title: "Region" }),
		postal: Schema.optionalKey(Schema.String).annotate({ title: "Postal code" }),
	}).check(
		Schema.makeFilter((address) => {
			const country = countryOf(address.country)
			if (country === undefined) return undefined
			const issues: Array<{ path: ReadonlyArray<string>; issue: string }> = []
			const postal = (address.postal ?? "").trim()
			if (country.postal !== null) {
				if (postal === "") issues.push({ path: ["postal"], issue: `Enter a ${noun(country.postal.label)}` })
				else if (!country.postal.pattern.test(postal.toUpperCase())) issues.push({ path: ["postal"], issue: `Enter a ${noun(country.postal.label)} like ${country.postal.example}` })
			}
			if (country.region?.required === true && (address.region ?? "").trim() === "") {
				issues.push({ path: ["region"], issue: `${country.region.options === undefined ? "Enter" : "Choose"} a ${noun(country.region.label)}` })
			}
			return issues
		}),
	),
)

type Name = (typeof Address.names)[number]

const Message = UiSchema.TaggedEnum({
	UpdatedField: { name: Schema.String, value: Schema.String },
	BlurredField: { name: Schema.String },
	Submitted: {},
	SucceededSaveAddress: {},
	FailedSaveAddress: { field: Schema.String, message: Schema.String },
})

// stands in for the billing service, which checks a US ZIP code against the city
class SaveAddress extends Command.Service<SaveAddress>()("example/SaveAddress", {
	args: { country: Schema.String, postal: Schema.optional(Schema.String) },
	success: Message,
}) {
	static readonly layer = this.toLayer(({ country, postal }) =>
		Effect.sleep("800 millis").pipe(
			Effect.as(
				country === "US" && postal === "00000"
					? Message.FailedSaveAddress({ field: "postal", message: "We couldn't find this ZIP code. Check it and try again." })
					: Message.SucceededSaveAddress(),
			),
		))
}

const styles = stylex.create({
	form: { display: "grid", gap: space.xl, inlineSize: "min(100%, 36rem)", containerType: "inline-size" },
	title: { margin: 0, fontSize: font.lg, fontWeight: 600, letterSpacing: tracking.title },
	saved: { margin: 0, paddingBlock: space.sm, paddingInline: space.md, borderRadius: corner.control, backgroundColor: `color-mix(in srgb, ${color.success} 10%, ${color.panel})`, color: color.success, fontSize: font.sm },
})

const FORM = "billing"

// the summary names the fields as this country does
const labelsOf = (country: Country) => ({
	city: country.cityLabel,
	...(country.region === null ? {} : { region: country.region.label }),
	...(country.postal === null ? {} : { postal: country.postal.label }),
})

const empty = { name: "", company: "", country: "US", line1: "", line2: "", city: "", region: "", postal: "" }

export const BillingAddressNoDeps = Html.component({
	name: "BillingAddress",
	model: Schema.Struct({ form: Address.State, saving: Schema.Boolean, saved: Schema.Boolean }),
	message: Message,
}).make({
	init: () => ({ form: Address.init(empty), saving: false, saved: false }),
	update: {
		UpdatedField: ($, { name, value }) => {
			if ($.model.saving) return $.model
			const form = Address.change($.model.form, name, value)
			// a region from another country means nothing here
			return $.evolve({ saved: false, form: name === "country" ? Address.change(form, "region", "") : form })
		},
		BlurredField: ($, { name }) => $.evolve({ form: (form) => Address.blur(form, name) }),
		Submitted: ($) => {
			if ($.model.saving) return $.model
			const form = Address.submit($.model.form)
			const checked = Address.validate(form)
			return Option.match(checked.value, {
				onNone: () => {
					const first = checked.firstError()
					return first === undefined ? $.evolve({ form }) : $.evolve({ form }).run(focusField(FORM, first))
				},
				onSome: (address) =>
					$.evolve({ form, saving: true }).run(SaveAddress.make({ country: address.country, ...(address.postal === undefined ? {} : { postal: address.postal.trim() }) })),
			})
		},
		SucceededSaveAddress: ($) => $.evolve({ saving: false, saved: true, form: (form) => Address.saved(form) }),
		FailedSaveAddress: ($, { field, message }) =>
			$.evolve({ saving: false, form: (form) => Address.reject(form, { [field]: message }) }).run(focusField(FORM, field)),
	},
	view: (h, model) => {
		const country: Country = countryOf(model.form.values.country) ?? countries[0]!
		const checked = Address.validate(model.form, {}, labelsOf(country))
		const values = model.form.values

		const text = (name: Name, label: string, autocomplete: string, options: { readonly required?: boolean; readonly optional?: boolean; readonly style?: stylex.StyleXStyles; readonly inputMode?: string } = {}) => {
			const field = checked.field(name)
			return FormField(h, {
				id: fieldId(FORM, name),
				label,
				...(options.required === true ? { required: true } : {}),
				...(options.optional === true ? { optional: true } : {}),
				...(field.error === undefined ? {} : { error: field.error }),
				...(options.style === undefined ? {} : { style: options.style }),
			}, (attrs) =>
				Input(h, { invalid: field.error !== undefined })
					.attrs({ ...attrs, autocomplete, inputmode: options.inputMode, readonly: model.saving ? "" : undefined })
					.value(values[name])
					.on("input", ({ value }) => Message.UpdatedField({ name, value }))
					.on("blur", Message.BlurredField({ name })))
		}
		const region = country.region === null
			? null
			: country.region.options === undefined
				? text("region", country.region.label, "address-level1", country.region.required ? { required: true } : { optional: true })
				: FormField(h, {
						id: fieldId(FORM, "region"),
						label: country.region.label,
						...(country.region.required ? { required: true } : { optional: true }),
						...(checked.field("region").error === undefined ? {} : { error: checked.field("region").error! }),
					}, (attrs) =>
						Select(h, { invalid: checked.field("region").error !== undefined })
							.attrs({ ...attrs, autocomplete: "address-level1", disabled: model.saving ? "" : undefined })
							.value(values.region)
							.on("change", ({ value }) => Message.UpdatedField({ name: "region", value }))
							.on("blur", Message.BlurredField({ name: "region" }))
							.children(
								h.option.attrs({ value: "" }).children(`Choose a ${country.region!.label.toLowerCase()}`),
								country.region!.options!.map((option) => h.option.attrs({ value: option }).children(option)),
							))
		const postal = country.postal === null
			? null
			: text("postal", country.postal.label, "postal-code", { required: true, inputMode: country.postal.numeric ? "numeric" : "text" })
		const city = text("city", country.cityLabel, "address-level2", { required: true })
		return h.form
			.attrs({ id: FORM, novalidate: "", "aria-labelledby": `${FORM}-title`, ...sx(styles.form) })
			.on("submit", Message.Submitted())
			.children(
				h.h3.attrs({ id: `${FORM}-title`, ...sx(styles.title) }).children("Billing address"),
				ErrorSummary(h, { form: FORM, errors: checked.errors, submits: model.form.submits }),
				FieldGrid(h, [
					text("name", "Full name", "name", { required: true }),
					text("company", "Company", "organization", { optional: true }),
					FormField(h, { id: fieldId(FORM, "country"), label: "Country", required: true, style: fullRow }, (attrs) =>
						Select(h).attrs({ ...attrs, autocomplete: "country", disabled: model.saving ? "" : undefined })
							.value(values.country)
							.on("change", ({ value }) => Message.UpdatedField({ name: "country", value }))
							.children(countries.map((c) => h.option.attrs({ value: c.code }).children(c.name)))),
					// in Japan the postal code comes first, and finds the rest
					country.postalFirst ? postal : null,
					text("line1", "Street address", "address-line1", { required: true, style: fullRow }),
					text("line2", country.line2Label, "address-line2", { optional: true, style: fullRow }),
				]),
				FieldGrid(h, country.postalFirst ? [region, city] : [city, region, postal], { columns: country.region === null || country.postal === null || country.postalFirst ? 2 : 3 }),
				h.p.attrs({ role: "status", ...sx(liveRegion.quiet, styles.saved) }).children(model.saved ? "Address saved. It'll appear on your next invoice." : null),
				FormActions(h, [
					Button(h, { tone: "primary", type: "submit" })
						.attrs({ "aria-disabled": model.saving ? "true" : undefined })
						.children(model.saving ? "Saving…" : "Save address"),
				]),
			)
	},
})

export const BillingAddress = BillingAddressNoDeps.pipe(Component.provide(SaveAddress.layer))

export const example = {
	title: "Billing address by country",
	description: "Switch the country: the labels, the required fields, their order and the postal format follow it. Try ZIP 00000 to see the server refuse it.",
	order: 2,
}
