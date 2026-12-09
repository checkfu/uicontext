import { Chart } from "../../../src/native/Chart.ts"
import { costs, months, revenue, screen, seriesOf } from "../demo.ts"

export default screen((h) => Chart(h, { type: "combo", label: "Orders and conversion", series: [seriesOf("orders", "Orders", revenue), { ...seriesOf("rate", "Conversion", costs, { mark: "line", axis: "end" }), points: months.map((x, i) => ({ x, y: (costs[i] ?? 0) / 1000 })) }], endFormat: { style: "percent" }, width: 340 }))
