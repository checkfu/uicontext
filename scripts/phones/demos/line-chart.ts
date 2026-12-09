import { Chart } from "../../../src/native/Chart.ts"
import { costs, none, revenue, screen, seriesOf, usd } from "../demo.ts"

export default screen((h) => Chart(h, { type: "line", label: "Revenue and costs", series: [seriesOf("revenue", "Revenue", revenue), seriesOf("costs", "Costs", costs, { line: "dashed" })], format: usd, width: 340, onSelect: none }))
