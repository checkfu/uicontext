import { FactGrid } from "../../../src/native/FactGrid.ts"
import { screen } from "../demo.ts"

export default screen((h) =>
	FactGrid(h, {
		label: "Account",
		facts: [
			{ label: "Plan", value: "Business", hint: "Renews 1 March" },
			{ label: "Seats", value: "48 of 50", tone: "warning" },
			{ label: "Lifetime value", value: "$48,200", hint: "+12% this year" },
			{ label: "Open tickets", value: "0", tone: "success" },
		],
	}))
