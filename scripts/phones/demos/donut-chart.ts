import { PieChart } from "../../../src/native/PieChart.ts"
import { none, screen } from "../demo.ts"

const customers = [
	{ id: "free", label: "Free", value: 1240 },
	{ id: "pro", label: "Pro", value: 620 },
	{ id: "team", label: "Team", value: 310 },
	{ id: "enterprise", label: "Enterprise", value: 74 },
]

export default screen((h) => PieChart(h, { label: "Customers by plan", data: customers, center: "customers", onSelect: none }))
