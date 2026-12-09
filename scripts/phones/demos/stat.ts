import { StatTile } from "../../../src/native/StatTile.ts"
import { screen } from "../demo.ts"

export default screen((h) =>
	h.view.style({ flexDirection: "row", gap: 12 }).children(
		h.view.style({ flex: 1 }).children(StatTile(h, { label: "Revenue", value: 48210, format: { style: "currency", currency: "USD" }, change: { value: 0.124, period: "vs Oct" }, trend: [31, 34, 33, 38, 41, 40, 45, 48], locale: "en-US" })),
		h.view.style({ flex: 1 }).children(StatTile(h, { label: "Churn", value: 0.021, format: { style: "percent" }, change: 0.004, changeFormat: { style: "percent" }, good: "down", trend: [1.6, 1.8, 1.7, 2, 2.1, 2.1], locale: "en-US" })),
	),
)
