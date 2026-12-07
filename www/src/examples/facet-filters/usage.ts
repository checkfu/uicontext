import type { Html } from "effect/ui/html"
import { type FacetValue, FacetFilters } from "../../../../src/FacetFilters.ts"

export const Filters = <M>(h: Html.H<M>, value: FacetValue, change: (value: FacetValue) => M) =>
	FacetFilters(h, {
		props: {
			facets: [
				{ kind: "options", id: "size", label: "Size", options: [{ value: "s", label: "Small", count: 12 }, { value: "m", label: "Medium", count: 0 }] },
				{ kind: "range", id: "price", label: "Price", min: 0, max: 200, currency: "USD" },
			],
			value,
		},
		onEmit: { RequestedChange: ({ value: next }) => change(next) },
	})
