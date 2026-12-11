import type * as Native from "@effect/ui-native/Native"
import type { ChartColor, ChartFormat } from "../charts/Data.ts"
import { formatValue } from "../charts/Format.ts"
import { seriesColor, sparkShape } from "../charts/Shapes.ts"
import { labels, localeRead } from "../locale/labels.ts"
import { sparklineLabels } from "../locale/en/sparkline.ts"
import { Drawing, Shape } from "./Icon.ts"
import { dot } from "./Chart.ts"
import { themeOf } from "./Theme.ts"

const { t } = labels(sparklineLabels)

// Sparkline on a phone: a trend the size of a word, beside a number or in a row. No axes and
// nothing to press: the number next to it says what matters, and its name says the rest ("from
// 1,204 to 1,388, low 1,150, high 1,402").
//
//   Sparkline(h, { label: "Signups, last 12 weeks", values, area: true })

export interface SparklineOptions {
	readonly values: ReadonlyArray<number | null>
	/** what it shows, for its accessible name: "Signups, last 12 weeks" */
	readonly label: string
	readonly format?: ChartFormat | undefined
	/** points; 64 by default */
	readonly width?: number | undefined
	/** points; 24 by default */
	readonly height?: number | undefined
	/** a soft fill under the line */
	readonly area?: boolean | undefined
	/** dots on the lowest and highest values */
	readonly extremes?: boolean | undefined
	readonly color?: ChartColor | undefined
	readonly locale?: string | undefined
	/** names it for tests: `Locator.testId(...)` */
	readonly testID?: string | undefined
}

// the line sits this far inside the box, so the dots at its ends aren't clipped
const inset = 3

/** A word-sized trend line, its latest value marked, and optionally its low and high. */
export const Sparkline = <M>(h: Native.H<M>, options: SparklineOptions) => {
	const theme = themeOf(h)
	const width = options.width ?? 64
	const height = options.height ?? 24
	const locale = options.locale ?? localeRead(h)?.locale
	const root = h.view.style({ width, height, flexShrink: 0 }).prop("accessible", true).prop("role", "img").prop("testID", options.testID)
	const shape = sparkShape(options.values, width - inset * 2, height - inset * 2, options.area === true)
	if (shape === undefined) return root.prop("accessibilityLabel", t(h, "sparkline.labelNoData", { label: options.label }))
	const color = seriesColor(options.color, 0, theme.scheme, theme.color.accent)
	const f = (v: number) => formatValue(v, options.format, locale)
	const text = `${options.label}: from ${f(shape.first)} to ${f(shape.lastValue)}, low ${f(shape.lo)}, high ${f(shape.hi)}.`
	const at = ([x, y]: readonly [number, number]) => [x + inset, y + inset] as const
	const mark = (key: string, point: readonly [number, number], r: number, fill: string) => {
		const [x, y] = at(point)
		return Shape(h, { key, d: dot(x, y, r), fill, stroke: theme.color.panel, strokeWidth: 1.5 })
	}
	return root.prop("accessibilityLabel", text).children(
		Drawing(h, { width, height }, [
			shape.area === undefined ? null : Shape(h, { key: "area", d: moved(shape.area), fill: color, fillOpacity: 0.12 }),
			Shape(h, { key: "line", d: moved(shape.d), stroke: color, strokeWidth: 1.5 }),
			options.extremes === true && shape.hi !== shape.lo ? mark("low", shape.low, 2, theme.color.muted) : null,
			options.extremes === true && shape.hi !== shape.lo ? mark("high", shape.high, 2, theme.color.muted) : null,
			mark("last", shape.last, 3, color),
		]),
	)
}

// the shape is drawn from (0, 0); every coordinate pair moves in by the inset
const moved = (d: string) => d.replace(/(-?[\d.]+),(-?[\d.]+)/gu, (_, x: string, y: string) => `${Number(x) + inset},${Number(y) + inset}`)
