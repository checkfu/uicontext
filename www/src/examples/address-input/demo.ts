import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Address, AddressInput, AddressSuggestion } from "../../../../src/AddressInput.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, font, space } from "../../../../src/tokens.stylex.ts"

const styles = stylex.create({
	wrap: { display: "grid", gap: space.md, inlineSize: "min(100%, 34rem)" },
	said: { margin: 0, minBlockSize: "1.5em", fontSize: font.xs, color: color.muted },
})

// what a lookup service would find; the app filters by what's typed and the country
export const known: ReadonlyArray<AddressSuggestion> = [
	{ id: "a1", label: "1 Ferry Plaza, San Francisco, CA", address: { country: "US", line1: "1 Ferry Plaza", line2: "", city: "San Francisco", region: "CA", postal: "94111" } },
	{ id: "a2", label: "120 Harbor Street, Portland, OR", address: { country: "US", line1: "120 Harbor Street", line2: "", city: "Portland", region: "OR", postal: "97204" } },
	{ id: "a3", label: "1200 Harbor Street, Seattle, WA", address: { country: "US", line1: "1200 Harbor Street", line2: "Suite 400", city: "Seattle", region: "WA", postal: "98101" } },
	{ id: "a4", label: "45 Birchwood Lane, Austin, TX", address: { country: "US", line1: "45 Birchwood Lane", line2: "", city: "Austin", region: "TX", postal: "78701" } },
	{ id: "a5", label: "88 Front Street West, Toronto, ON", address: { country: "CA", line1: "88 Front Street West", line2: "", city: "Toronto", region: "ON", postal: "M5J 1E6" } },
	{ id: "a6", label: "12 Harbour Road, Bristol", address: { country: "GB", line1: "12 Harbour Road", line2: "", city: "Bristol", region: "", postal: "BS1 5DB" } },
]

export const lookUp = (query: string, country: string) => {
	const q = query.trim().toLowerCase()
	return known.filter((s) => s.address.country === country && s.label.toLowerCase().includes(q)).slice(0, 5)
}

const empty: Address = { country: "US", line1: "", line2: "", city: "", region: "", postal: "" }

const Message = UiSchema.TaggedEnum({
	Changed: { value: Address, complete: Schema.Boolean },
	LookedUp: { query: Schema.String, country: Schema.String },
})

export const Shipping = Html.component({
	name: "Shipping",
	model: Schema.Struct({ address: Address, complete: Schema.Boolean, found: Schema.Array(AddressSuggestion) }),
	message: Message,
}).make({
	init: () => ({ address: empty, complete: false, found: [] }),
	update: {
		Changed: ($, { value, complete }) => $.evolve({ address: value, complete }),
		LookedUp: ($, { query, country }) => $.evolve({ found: lookUp(query, country) }),
	},
	view: (h, model) =>
		h.div.attrs(sx(styles.wrap)).children(
			AddressInput(h, {
				key: "shipping",
				props: { label: "Shipping address", value: model.address, suggestions: model.found, locale: "en-US" },
				onEmit: {
					RequestedChange: ({ value, complete }) => Message.Changed({ value, complete }),
					RequestedSuggestions: ({ query, country }) => Message.LookedUp({ query, country }),
				},
			}),
			h.p.attrs({ "aria-live": "polite", ...sx(styles.said) }).children(model.complete ? "Ready to ship." : "Not complete yet."),
		),
})

export const example = { title: "Shipping", description: "Type “harbor” and pick an address to fill every field. Switch the country to see the fields change; leave a postcode to check it." }
