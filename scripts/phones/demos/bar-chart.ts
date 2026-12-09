import { Chart } from "../../../src/native/Chart.ts"
import { none, revenue, screen, seriesOf } from "../demo.ts"

export default screen((h) => Chart(h, { type: "bar", label: "Signups by month", series: [seriesOf("signups", "Signups", revenue)], width: 340, active: "Jun", onSelect: none }))
