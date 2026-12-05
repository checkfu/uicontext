import type { Html } from "effect/ui/html"
import { type Address, AddressInput, type AddressSuggestion } from "../../../../src/AddressInput.ts"

export const ShippingAddress = <M>(
	h: Html.H<M>,
	value: Address,
	found: ReadonlyArray<AddressSuggestion>,
	changed: (value: Address, complete: boolean) => M,
	lookUp: (query: string, country: string) => M,
) =>
	AddressInput(h, {
		props: { label: "Shipping address", value, suggestions: found },
		onEmit: {
			RequestedChange: ({ value, complete }) => changed(value, complete),
			RequestedSuggestions: ({ query, country }) => lookUp(query, country),
		},
	})
