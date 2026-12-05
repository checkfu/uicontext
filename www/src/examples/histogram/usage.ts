import type { Html } from "effect/ui/html"
import { Histogram, quantile } from "../../../../src/charts/Histogram.ts"

export const Spread = <M>(h: Html.H<M>, values: ReadonlyArray<number>) =>
	Histogram(h, {
		props: {
			label: "Response time",
			values,
			format: { style: "unit", unit: "millisecond" },
			markers: [{ value: quantile(values, 0.95) ?? 0, label: "p95" }],
		},
		onEmit: { ChangedRange: () => undefined, CommittedRange: () => undefined },
	})
