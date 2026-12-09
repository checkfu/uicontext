import { Sparkline } from "../../../src/native/Sparkline.ts"
import { costs, revenue, row, screen } from "../demo.ts"

export default screen(row(
	(h) => Sparkline(h, { label: "Signups, last 8 months", values: revenue, area: true }),
	(h) => Sparkline(h, { label: "Costs, last 8 months", values: costs, extremes: true, color: 2, width: 96 }),
))
