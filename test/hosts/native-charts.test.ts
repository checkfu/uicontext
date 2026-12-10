import * as Native from "@effect/ui-native/Native"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { UiSchema } from "effect/ui"
import { Locator, Scene } from "effect/ui/testing"
import { Schema } from "effect"
import { describe, expect, it } from "vitest"
import type { ChartProps as WebChartProps } from "../../src/charts/Chart.ts"
import { chartLayout } from "../../src/charts/ChartLayout.ts"
import type { PieChartProps as WebPieChartProps } from "../../src/charts/PieChart.ts"
import { arc, chartPalette, pieSlices, seriesColor, sliceAngles, sparkShape } from "../../src/charts/Shapes.ts"
import type { SparklineOptions as WebSparklineOptions } from "../../src/charts/Sparkline.ts"
import { Chart, type ChartOptions } from "../../src/native/Chart.ts"
import { PieChart, type PieChartOptions } from "../../src/native/PieChart.ts"
import { Sparkline, type SparklineOptions } from "../../src/native/Sparkline.ts"
import { themeSource } from "../../src/native/Theme.ts"
import { role, styleOf, type Accepts, parity } from "./native.ts"

// Charts on a phone: the browser's layout at the phone's width, drawn by the native SVG views. The
// values at one x sit above the plot; each x is a button a screen reader steps through.


// a phone reads each x as a button, so there's no table to toggle
parity<Accepts<ChartOptions<never>, Omit<WebChartProps, "tableToggle">>>(true)
parity<Accepts<PieChartOptions<never>, Omit<WebPieChartProps, "tableToggle">>>(true)
// `style` is StyleX's; a phone draws at a width in points, so `width` takes no "fill"
parity<Accepts<SparklineOptions, Omit<WebSparklineOptions, "style" | "width">>>(true)

const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun"]
const series = [
	{ id: "revenue", label: "Revenue", points: months.map((x, i) => ({ x, y: 40 + i * 5 })) },
	{ id: "costs", label: "Costs", points: months.map((x, i) => ({ x, y: 30 + i })), line: "dashed" as const },
]
const plans = [
	{ id: "free", label: "Free", value: 600 },
	{ id: "pro", label: "Pro", value: 300 },
	{ id: "team", label: "Team", value: 100 },
]

const Message = UiSchema.TaggedEnum({
	Read: { x: Schema.Union([Schema.String, Schema.Number]) },
	Toggled: { id: Schema.String, hidden: Schema.Boolean },
	Picked: { id: Schema.String },
	Retried: {},
})

const Harness = Native.component({
	name: "Charts",
	props: Schema.Struct({ type: Schema.Literals(["line", "area", "bar", "combo"]), status: Schema.optional(Schema.Literals(["ready", "loading", "error"])) }),
	model: Schema.Struct({ active: Schema.NullOr(Schema.Union([Schema.String, Schema.Number])), hidden: Schema.Array(Schema.String), plan: Schema.NullOr(Schema.String), retries: Schema.Number }),
	message: Message,
	reads: { theme: themeSource },
}).make({
	init: () => ({ active: null, hidden: [], plan: null, retries: 0 }),
	update: {
		Read: ($, { x }) => $.evolve({ active: x }),
		Toggled: ($, { id, hidden }) => $.evolve({ hidden: hidden ? [...$.model.hidden, id] : $.model.hidden.filter((h) => h !== id) }),
		Picked: ($, { id }) => $.evolve({ plan: id }),
		Retried: ($) => $.evolve({ retries: $.model.retries + 1 }),
	},
	view: (h, model) =>
		h.view.children(
			Chart(h, {
				type: h.props.type,
				label: "Revenue and costs",
				series,
				format: { style: "currency", currency: "USD", digits: 0 },
				width: 320,
				active: model.active,
				hidden: model.hidden,
				status: h.props.status,
				error: "The server timed out.",
				onSelect: (x) => Message.Read({ x }),
				onToggle: (id, hidden) => Message.Toggled({ id, hidden }),
				onRetry: Message.Retried(),
				testID: "chart",
			}),
			PieChart(h, { label: "Customers by plan", data: plans, center: "customers", active: model.plan, onSelect: (id) => Message.Picked({ id }), testID: "pie" }),
			Sparkline(h, { label: "Signups", values: [3, 5, null, 4, 8], area: true, extremes: true, testID: "spark" }),
			Sparkline(h, { label: "Nothing", values: [null, null], testID: "none" }),
			h.text.children(`retries ${model.retries};`),
		),
})

const tap = { x: 0, y: 0 }
const shapes = (node: Locator.Node): ReadonlyArray<Locator.Node> =>
	(node.children ?? []).flatMap((child) => (typeof child === "object" ? (child.tag === "svgPath" ? [child] : shapes(child)) : []))

describe("native charts", () => {
	it("draws the browser's layout: one gridline per tick and each series' line", () => {
		const s = Scene.start(Harness, { type: "line" })
		const layout = chartLayout({ type: "line", label: "x", series, format: { style: "currency", currency: "USD", digits: 0 }, height: 200 }, 320, [])
		const drawn = shapes(s.get(Locator.testId("chart")))
		const ds = drawn.map((n) => styleOf(n).d)
		for (const mark of layout.marks) expect(ds).toContain(mark.line)
		expect(drawn.filter((n) => styleOf(n).strokeWidth === 1).length).toBeGreaterThanOrEqual(layout.yTicks.length)
		// a dashed series keeps its dashes, and colors follow the palette
		const costs = drawn.find((n) => styleOf(n).d === layout.marks[1]?.line)!
		expect(styleOf(costs)).toMatchObject({ strokeDasharray: [4, 3], stroke: seriesColor(undefined, 1, "light") })
		for (const tick of layout.yTicks) s.expect(Locator.text(tick.label)).toExist()
	})

	it("reads the latest x above the plot, and a press on an x reads that one", () => {
		const s = Scene.start(Harness, { type: "line" })
		s.expect(Locator.text("Jun")).toExist()
		s.expect(Locator.text("$65")).toExist()
		const mar = role("button", { name: /^Mar: Revenue \$50, Costs \$32$/u })
		expect(styleOf(s.get(mar)).accessibilityState).toEqual({ selected: false })
		s.fire(mar, "press", tap)
		expect(styleOf(s.get(mar)).accessibilityState).toEqual({ selected: true })
		s.expect(Locator.text("$50")).toExist()
		expect(s.all(role("button", { name: /^(Jan|Feb|Mar|Apr|May|Jun):/u }))).toHaveLength(6)
	})

	it("bars dim all but the x being read", () => {
		const s = Scene.start(Harness, { type: "bar" })
		s.fire(role("button", { name: /^Feb:/u }), "press", tap)
		const bars = shapes(s.get(Locator.testId("chart"))).filter((n) => styleOf(n).fill !== "none" && styleOf(n).fillOpacity !== undefined)
		expect(bars.filter((n) => styleOf(n).fillOpacity === 1)).toHaveLength(2)
		expect(bars.filter((n) => styleOf(n).fillOpacity === 0.55)).toHaveLength(10)
	})

	it("the legend's series are switches that hide and show them", () => {
		const s = Scene.start(Harness, { type: "line" })
		const costs = role("switch", { name: "Costs" })
		expect(styleOf(s.get(costs)).accessibilityState).toEqual({ checked: true })
		s.fire(costs, "press", tap)
		expect(styleOf(s.get(costs)).accessibilityState).toEqual({ checked: false })
		expect(s.all(role("button", { name: /^Mar: Revenue \$50$/u }))).toHaveLength(1)
		s.fire(role("switch", { name: "Revenue" }), "press", tap)
		s.expect(Locator.text("Every series is hidden.")).toExist()
	})

	it("says when it's loading or failed, and Retry asks again", () => {
		Scene.start(Harness, { type: "area", status: "loading" }).expect(role("progressbar", { name: "Loading chart" })).toExist()
		const s = Scene.start(Harness, { type: "area", status: "error" })
		s.expect(Locator.text("Couldn't load this chart.")).toExist()
		s.expect(Locator.text("The server timed out.")).toExist()
		s.fire(role("button", { name: "Retry" }), "press", tap)
		s.expect(Locator.text("retries 1;")).toExist()
	})

	it("follows the scheme", () => {
		const s = Scene.start(Harness, { type: "line" })
		s.shared(themeSource.provider, { name: "default", scheme: "dark", reduceMotion: false, fonts: {} })
		const ds = shapes(s.get(Locator.testId("chart"))).map((n) => styleOf(n).stroke)
		expect(ds).toContain(seriesColor(undefined, 0, "dark"))
		expect(ds).toContain(chartPalette.grid[1])
	})

	it("Donut: the total in the middle, a row per slice, and a pressed row read in the middle", () => {
		const s = Scene.start(Harness, { type: "line" })
		s.expect(role("img", { name: "Customers by plan. Total 1,000." })).toExist()
		s.expect(Locator.text("customers")).toExist()
		expect(shapes(s.get(Locator.testId("pie")))).toHaveLength(3)
		const pro = role("button", { name: "Pro, 300 · 30%" })
		s.fire(pro, "press", tap)
		expect(styleOf(s.get(pro)).accessibilityState).toEqual({ selected: true })
		s.expect(Locator.text("Pro · 30%")).toExist()
	})

	it("Sparkline: an image named by its range, breaking at gaps, with its low, high and latest marked", () => {
		const s = Scene.start(Harness, { type: "line" })
		s.expect(role("img", { name: "Signups: from 3 to 8, low 3, high 8." })).toExist()
		const drawn = shapes(s.get(Locator.testId("spark")))
		// area, line, low, high, latest
		expect(drawn).toHaveLength(5)
		expect(String(styleOf(drawn[1]!).d).match(/M/gu)).toHaveLength(2)
		s.expect(role("img", { name: "Nothing: no data" })).toExist()
	})
})

describe("shared chart shapes", () => {
	it("the palette holds the browser's chart colors", () => {
		const stylesheet = readFileSync(join(import.meta.dirname, "../../src/charts/chart.stylex.ts"), "utf8")
		const pairs = [...stylesheet.matchAll(/(s\d|quiet|grid|axis): "light-dark\((#\w+), (#\w+)\)"/gu)].map((m) => [m[1], m[2], m[3]])
		// the first slot reads the theme's accent; the rest are the same pairs
		expect(stylesheet).toMatch(/\bs1: color\.accent,/u)
		expect(pairs.filter(([k]) => k?.startsWith("s")).map(([, l, d]) => [l, d])).toEqual(chartPalette.slots.slice(1).map((p) => [...p]))
		for (const key of ["quiet", "grid", "axis"] as const) expect(pairs.find(([k]) => k === key)?.slice(1)).toEqual([...chartPalette[key]])
	})

	it("the first series takes the theme's accent; a chosen slot or the quiet series doesn't", () => {
		expect(seriesColor(undefined, 0, "light", "#1f5fd6")).toBe("#1f5fd6")
		expect(seriesColor(1, 3, "dark", "#8ab4ff")).toBe("#8ab4ff")
		expect(seriesColor(undefined, 1, "light", "#1f5fd6")).toBe(chartPalette.slots[1][0])
		expect(seriesColor("quiet", 0, "light", "#1f5fd6")).toBe(chartPalette.quiet[0])
		expect(seriesColor(undefined, 0, "light")).toBe(chartPalette.slots[0][0])
	})

	it("slices fold past eight, angles share the circle, and a whole ring draws as two arcs", () => {
		const many = Array.from({ length: 10 }, (_, i) => ({ id: `d${i}`, label: `D${i}`, value: 10 - i }))
		const slices = pieSlices(many)
		expect(slices).toHaveLength(8)
		expect(slices.at(-1)).toMatchObject({ id: "other", value: 3 + 2 + 1 })
		const angles = sliceAngles([1, 1, 2])
		expect(angles.at(-1)?.[1]).toBeCloseTo(Math.PI * 2)
		expect(angles[1]?.[0]).toBeCloseTo(Math.PI / 2)
		expect(arc(50, 50, 50, 30, 0, Math.PI * 2).match(/M/gu)).toHaveLength(2)
	})

	it("a sparkline's shape breaks at gaps and spans its box", () => {
		const shape = sparkShape([1, null, 2, 3], 100, 10, true)!
		expect(shape.d).toBe("M0,10M66.7,5L100,0")
		expect(shape.area).toBeDefined()
		expect(shape.last).toEqual([100, 0])
		expect(sparkShape([null], 100, 10)).toBeUndefined()
	})
})
