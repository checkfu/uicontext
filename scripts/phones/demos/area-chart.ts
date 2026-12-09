import { Chart } from "../../../src/native/Chart.ts"
import { costs, revenue, screen, seriesOf, usd } from "../demo.ts"

export default screen((h) => Chart(h, { type: "area", label: "Revenue by plan", stacked: "stacked", series: [seriesOf("pro", "Pro", costs), seriesOf("team", "Team", revenue.map((v) => v / 2))], format: usd, width: 340, curve: "smooth" }))
