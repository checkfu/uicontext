import { Histogram, quantile } from "../../../../src/charts/Histogram.ts"
import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { sx } from "../../../../src/Sx.ts"

const styles = stylex.create({ wrap: { inlineSize: "min(100%, 44rem)" } })

// a fixed seed, so every visit draws the same requests
const seeded = (seed: number) => {
	let state = seed >>> 0
	return () => {
		state = (state * 1664525 + 1013904223) >>> 0
		return state / 2 ** 32
	}
}

// response times: most fast, a long slow tail, and this week a little faster than last
const latencies = (seed: number, center: number, count: number) => {
	const random = seeded(seed)
	return Array.from({ length: count }, () => {
		const normal = Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random())
		return Math.round(Math.min(900, Math.exp(Math.log(center) + 0.45 * normal)))
	})
}

export const thisWeek = latencies(11, 120, 2400)
export const lastWeek = latencies(29, 150, 2400)

export const ResponseTimes = <M>(h: Html.H<M>) =>
	h.div.attrs(sx(styles.wrap)).children(
		Histogram(h, {
			key: "latency",
			props: {
				id: "latency",
				label: "Checkout API, response time",
				values: thisWeek,
				compare: lastWeek,
				names: ["This week", "Last week"],
				unit: "request",
				bins: 30,
				domain: [0, 600],
				format: { style: "unit", unit: "millisecond", digits: 0 },
				markers: [
					{ value: quantile(thisWeek, 0.5)!, label: "Median" },
					{ value: quantile(thisWeek, 0.95)!, label: "p95" },
				],
				locale: "en-US",
			},
			onEmit: { ChangedRange: () => undefined, CommittedRange: () => undefined },
		}),
	)

export const example = { title: "Response times", description: "This week's requests as bars and last week's as a line over them, with the median and p95 marked. Point at a bar, or Tab to the chart and use the arrows." }
