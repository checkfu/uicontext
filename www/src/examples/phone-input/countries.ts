import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { FormField } from "../../../../src/FormControls.ts"
import { PhoneInput } from "../../../../src/PhoneInput.ts"
import { sx } from "../../../../src/Sx.ts"
import { space } from "../../../../src/tokens.stylex.ts"

const styles = stylex.create({ grid: { display: "grid", gap: space.lg, inlineSize: "min(100%, 24rem)" } })

// a shop that ships to a few countries offers only those, and fills in a saved number
const Message = UiSchema.TaggedEnum({ ChangedCourier: { value: Schema.String }, ChangedFrench: { value: Schema.String } })

export const ShippingContact = Html.component({
	name: "ShippingContact",
	model: Schema.Struct({ courier: Schema.String, french: Schema.String }),
	message: Message,
}).make({
	init: () => ({ courier: "+4915123456789", french: "" }),
	update: {
		ChangedCourier: ($, { value }) => $.evolve({ courier: value }),
		ChangedFrench: ($, { value }) => $.evolve({ french: value }),
	},
	view: (h, model) =>
		h.div.attrs(sx(styles.grid)).children(
			FormField(h, { id: "ship-phone", label: "Phone for the courier", description: "Only for delivery questions." }, (field) =>
				PhoneInput(h, {
					key: "ship",
					props: { field, value: model.courier, countries: ["DE", "AT", "CH", "NL", "FR"] },
					onEmit: { RequestedChange: ({ value }) => Message.ChangedCourier({ value }) },
				})),
			FormField(h, { id: "ship-phone-fr", label: "Phone, in French", optional: true }, (field) =>
				PhoneInput(h, {
					key: "ship-fr",
					props: { field, value: model.french, country: "FR", locale: "fr", countries: ["FR", "BE", "CH", "LB"] },
					onEmit: { RequestedChange: ({ value }) => Message.ChangedFrench({ value }) },
				})),
			FormField(h, { id: "ship-phone-off", label: "Office line" }, (field) =>
				PhoneInput(h, { key: "office", props: { field, value: "+12125550199", disabled: true } })),
		),
})

export const example = { title: "A few countries, a saved number", description: "`countries` sets which countries are offered and in what order. `locale` sets the language of their names.", order: 1 }
