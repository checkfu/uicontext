import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { RadarChart } from "../../../../src/charts/Radar.ts"
import { sx } from "../../../../src/Sx.ts"

const styles = stylex.create({ wrap: { inlineSize: "min(100%, 44rem)" } })

// an assistant's evals, scored out of 100: this release against the last
export const axes = [
	{ id: "code", label: "Coding" },
	{ id: "math", label: "Math" },
	{ id: "reading", label: "Reading" },
	{ id: "tools", label: "Tool use" },
	{ id: "safety", label: "Safety" },
	{ id: "speed", label: "Speed" },
]

export const Evals = <M>(h: Html.H<M>) =>
	h.div.attrs(sx(styles.wrap)).children(
		RadarChart(h, {
			key: "evals",
			props: {
				id: "evals",
				label: "Evals, release 4.2 against 4.1",
				axes,
				max: 100,
				series: [
					{ id: "now", label: "Release 4.2", values: { code: 82, math: 74, reading: 88, tools: 79, safety: 91, speed: 66 } },
					{ id: "last", label: "Release 4.1", color: "quiet", dashed: true, values: { code: 71, math: 69, reading: 85, tools: 58, safety: 89, speed: 72 } },
				],
				locale: "en-US",
			},
		}),
	)

export const example = { title: "Two releases", description: "This release filled, the last one dashed. Point at a measure, or Tab to the chart and use the arrows, to read both on it." }
