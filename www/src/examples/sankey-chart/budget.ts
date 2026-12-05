import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { SankeyChart } from "../../../../src/charts/Sankey.ts"
import { sx } from "../../../../src/Sx.ts"

const styles = stylex.create({ wrap: { inlineSize: "min(100%, 52rem)" } })

// a bakery's month: where the money came from and where it went, in dollars
export const BakeryMonth = <M>(h: Html.H<M>) =>
	h.div.attrs(sx(styles.wrap)).children(
		SankeyChart(h, {
			key: "budget",
			props: {
				id: "budget",
				label: "Harbor Street Bakery, March: money in and out",
				height: 300,
				format: { style: "currency", currency: "USD", digits: 0 },
				locale: "en-US",
				nodes: [
					{ id: "shop", label: "Shop", color: 1 },
					{ id: "wholesale", label: "Wholesale", color: 2 },
					{ id: "catering", label: "Catering", color: 3 },
					{ id: "income", label: "Income", color: 5 },
					{ id: "staff", label: "Staff", color: 4 },
					{ id: "ingredients", label: "Ingredients", color: 6 },
					{ id: "rent", label: "Rent", color: 7 },
					{ id: "kept", label: "Kept", color: 8 },
				],
				links: [
					{ from: "shop", to: "income", value: 38200 },
					{ from: "wholesale", to: "income", value: 21400 },
					{ from: "catering", to: "income", value: 9600 },
					{ from: "income", to: "staff", value: 31800 },
					{ from: "income", to: "ingredients", value: 17300 },
					{ from: "income", to: "rent", value: 8500 },
					{ from: "income", to: "kept", value: 11600 },
				],
			},
			onEmit: { RequestedOpen: () => undefined },
		}),
	)

export const example = { title: "Money in and out", description: "Three sources join in one bar and split four ways; format writes the amounts as dollars.", order: 1 }
