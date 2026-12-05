import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Address, AddressInput } from "../../../../src/AddressInput.ts"
import { sx } from "../../../../src/Sx.ts"
import { space } from "../../../../src/tokens.stylex.ts"

const styles = stylex.create({ wrap: { display: "grid", gap: space.md, inlineSize: "min(100%, 34rem)" } })

const Message = UiSchema.TaggedEnum({ Changed: { value: Address } })

// a registered office, from the countries a company can be set up in, in the order the app keeps
export const Office = Html.component({
	name: "Office",
	model: Address,
	message: Message,
}).make({
	init: () => ({ country: "JP", line1: "2-1 Marunouchi", line2: "Birchwood Tower 12F", city: "Chiyoda", region: "Tokyo", postal: "100-0005" }),
	update: { Changed: ($, { value }) => value },
	view: (h, model) =>
		h.div.attrs(sx(styles.wrap)).children(
			AddressInput(h, {
				key: "office",
				props: { id: "office", label: "Registered office", value: model, countries: ["JP", "GB", "IE", "DE", "NL", "FR", "SE"], locale: "en-US" },
				onEmit: { RequestedChange: ({ value }) => Message.Changed({ value }), RequestedSuggestions: () => undefined },
			}),
		),
})

export const example = { title: "Another country first", description: "countries sets the list and its order. Japan's addresses start at the postal code; Ireland asks for an Eircode, the Netherlands for a postcode in capitals.", order: 1 }
