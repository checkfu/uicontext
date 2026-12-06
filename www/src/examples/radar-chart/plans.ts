import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { RadarChart } from "../../../../src/charts/Radar.ts"
import { sx } from "../../../../src/Sx.ts"

const styles = stylex.create({ wrap: { inlineSize: "min(100%, 44rem)" } })

// three hosting plans, each measure scored from 1 to 5
export const Plans = <M>(h: Html.H<M>) =>
	h.div.attrs(sx(styles.wrap)).children(
		RadarChart(h, {
			key: "plans",
			props: {
				id: "plans",
				label: "Harbor hosting plans",
				max: 5,
				rings: 5,
				axes: [
					{ id: "price", label: "Value" },
					{ id: "storage", label: "Storage" },
					{ id: "support", label: "Support" },
					{ id: "uptime", label: "Uptime" },
					{ id: "regions", label: "Regions" },
				],
				series: [
					{ id: "starter", label: "Starter", values: { price: 5, storage: 2, support: 2, uptime: 3, regions: 1 } },
					{ id: "team", label: "Team", values: { price: 4, storage: 4, support: 3, uptime: 4, regions: 3 } },
					{ id: "scale", label: "Scale", values: { price: 2, storage: 5, support: 5, uptime: 5, regions: 5 } },
				],
				locale: "en-US",
			},
		}),
	)

export const example = { title: "Three plans", description: "Press a name in the legend to hide its shape, so the other two are easier to read.", order: 1 }
