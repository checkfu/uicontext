import type { Html } from "effect/ui/html"
import { type RadarAxis, RadarChart, type RadarSeries } from "../../../../src/charts/Radar.ts"

export const Scores = <M>(h: Html.H<M>, axes: ReadonlyArray<RadarAxis>, series: ReadonlyArray<RadarSeries>) =>
	RadarChart(h, { props: { label: "Candidates against the role", axes, series, max: 5 } })
