import { describe, expect, it } from "vitest"
import { alignedTicks, chartLayout } from "../src/charts/Chart.ts"
import type { ChartSeries } from "../src/charts/Data.ts"
import { formatDelta, formatShort, formatTick, formatTime, formatValue, tickFormatter, timeOf } from "../src/charts/Format.ts"
import { funnelRates } from "../src/charts/Funnel.ts"
import { heatLevels, levelOf } from "../src/charts/Heatmap.ts"
import { pieSlices } from "../src/charts/PieChart.ts"
import { bands, decimate, linear, monotonePath, nearestIndex, niceStep, niceTicks, stack, timeTicks, unitFor } from "../src/charts/Scale.ts"

describe("scales and ticks", () => {
	it("steps by 1, 2, 2.5 or 5 times a power of ten", () => {
		expect(niceStep(100, 5)).toBe(20)
		expect(niceStep(1, 4)).toBe(0.25)
		expect(niceStep(48_213_904_117, 5)).toBe(10_000_000_000)
		expect(niceStep(0, 5)).toBe(1)
	})

	it("covers the range with round ticks, start and end on a tick", () => {
		expect(niceTicks(0, 248_120, 5).values).toEqual([0, 50_000, 100_000, 150_000, 200_000, 250_000])
		expect(niceTicks(-12.4, 48.2, 5).values).toEqual([-20, 0, 20, 40, 60])
		expect(niceTicks(0.1, 0.3, 2).values).toEqual([0.1, 0.2, 0.3])
	})

	it("gives a flat or empty range a readable axis", () => {
		expect(niceTicks(0, 0).values).toEqual([0, 0.2, 0.4, 0.6, 0.8, 1])
		expect(niceTicks(5, 5).min).toBe(0)
		expect(niceTicks(-3, -3).max).toBe(0)
		expect(niceTicks(Number.NaN, Number.POSITIVE_INFINITY).values).toEqual([0, 0.2, 0.4, 0.6, 0.8, 1])
	})

	it("keeps 0.1 + 0.2 off the axis", () => {
		for (const v of niceTicks(0, 0.7, 7).values) expect(String(v).length).toBeLessThan(5)
	})

	it("lines a second axis up with the first's gridlines", () => {
		const end = alignedTicks(3_700, 4_300, 4, false)
		expect(end.values).toHaveLength(5)
		expect(end.min).toBeLessThanOrEqual(3_700)
		expect(end.max).toBeGreaterThanOrEqual(4_300)
		expect(alignedTicks(0, 4_300, 4).values[0]).toBe(0)
	})

	it("maps, bands and finds the nearest point", () => {
		expect(linear(0, 10, 0, 100)(5)).toBe(50)
		expect(linear(3, 3, 0, 100)(3)).toBe(50)
		const b = bands(4, 0, 400, 0.5)
		expect(b.size).toBe(100)
		expect(b.center(1)).toBe(150)
		expect(nearestIndex([0, 10, 20, 30], 14)).toBe(1)
		expect(nearestIndex([0, 10, 20, 30], 16)).toBe(2)
		expect(nearestIndex([], 3)).toBe(-1)
	})
})

describe("stacking", () => {
	it("stacks positives up and negatives down from zero", () => {
		const [a, b] = stack([[10, -5], [5, -5]])
		expect(a).toEqual([[0, 10], [-5, 0]])
		expect(b).toEqual([[10, 15], [-10, -5]])
	})

	it("turns each x into shares of 100%, and leaves gaps empty", () => {
		const [a, b] = stack([[1, null], [3, 0]], true)
		expect(a?.[0]).toEqual([0, 0.25])
		expect(b?.[0]).toEqual([0.25, 1])
		expect(a?.[1]).toBeNull()
		expect(b?.[1]).toEqual([0, 0])
	})
})

describe("decimation", () => {
	it("keeps the first, lowest, highest and last point of each pixel column", () => {
		const xs = Array.from({ length: 10_000 }, (_, i) => i)
		const ys = xs.map((i) => (i === 5_000 ? 1_000 : i === 7_000 ? -1_000 : Math.sin(i)))
		const kept = decimate(xs, ys, (x) => x / 25)
		expect(kept.length).toBeLessThanOrEqual(400 * 4 + 4)
		expect(kept).toContain(5_000)
		expect(kept).toContain(7_000)
		expect(kept[0]).toBe(0)
		expect(kept.at(-1)).toBe(9_999)
	})

	it("keeps gaps so a broken line stays broken", () => {
		expect(decimate([0, 1, 2, 3], [1, null, 2, 3], (x) => x * 100)).toEqual([0, 1, 2, 3])
	})
})

describe("time", () => {
	const day = 86_400_000
	it("picks calendar ticks and the unit they read in", () => {
		const months = timeTicks(Date.UTC(2025, 11, 1), Date.UTC(2026, 10, 1), 6)
		expect(months.values.every((t) => new Date(t).getUTCDate() === 1)).toBe(true)
		expect(months.values.length).toBeLessThanOrEqual(7)
		const hours = timeTicks(Date.UTC(2026, 10, 30), Date.UTC(2026, 10, 30, 23), 8)
		expect(hours.unit).toBe("hour")
		const weeks = timeTicks(Date.UTC(2026, 8, 2), Date.UTC(2026, 10, 30), 6)
		expect(weeks.values.every((t) => new Date(t).getUTCDay() === 1 || new Date(t).getUTCDate() === 1)).toBe(true)
	})

	it("ticks no finer than the points are spaced", () => {
		const from = Date.UTC(2026, 11, 18)
		expect(timeTicks(from, from + day, 10, "day")).toEqual({ unit: "day", values: [from, from + day] })
		expect(timeTicks(from, from + day, 10, "hour").unit).toBe("hour")
		expect(["hour", "day"]).not.toContain(timeTicks(from, from + 28 * day, 10, "week").unit)
	})

	it("ticks quarters for points a quarter apart, and never leaves an axis bare", () => {
		const at = (month: number, date = 1) => Date.UTC(2026, month, date)
		expect(timeTicks(at(0), at(9), 8, "quarter")).toEqual({ unit: "quarter", values: [at(0), at(3), at(6), at(9)] })
		expect(timeTicks(at(3), at(9), 8, "quarter").values).toEqual([at(3), at(6), at(9)])
		// four weeks apart counts as a month, and no month starts between them
		expect(timeTicks(at(0, 2), at(0, 30), 8, "month").values.length).toBeGreaterThan(1)
	})

	it("names the unit from the spacing", () => {
		expect(unitFor(300_000)).toBe("hour")
		expect(unitFor(day)).toBe("day")
		expect(unitFor(7 * day)).toBe("week")
		expect(unitFor(30 * day)).toBe("month")
		expect(unitFor(365 * day)).toBe("year")
	})

	it("reads ISO dates and epoch times alike", () => {
		expect(timeOf("2026-11-30")).toBe(Date.UTC(2026, 10, 30))
		expect(timeOf(Date.UTC(2026, 0, 1))).toBe(Date.UTC(2026, 0, 1))
	})
})

describe("formats", () => {
	it("writes values in full and short", () => {
		expect(formatValue(248_120.5, { style: "currency", currency: "USD" }, "en-US")).toBe("$248,120.50")
		expect(formatShort(248_120, { style: "currency", currency: "USD" }, "en-US")).toBe("$248.1K")
		expect(formatShort(1_284, undefined, "en-US")).toBe("1,284")
		expect(formatShort(48_213_904_117, undefined, "en-US")).toBe("48.2B")
		expect(formatValue(0.0214, { style: "percent" }, "en-US")).toBe("2.1%")
		expect(formatValue(412.6, { style: "unit", unit: "millisecond", digits: 0 }, "en-US")).toBe("413 ms")
		expect(formatValue(null)).toBe("—")
		expect(formatValue(Number.NaN)).toBe("—")
	})

	it("follows the locale", () => {
		expect(formatValue(1_204_880, { style: "currency", currency: "EUR", digits: 0 }, "de-DE")).toMatch(/^1\.204\.880\s€$/u)
	})

	it("signs a change with a true minus", () => {
		expect(formatDelta(0.084, undefined, "en-US")).toBe("+8.4%")
		expect(formatDelta(-0.12, undefined, "en-US")).toBe("−12%")
		expect(formatDelta(0, undefined, "en-US")).toBe("0%")
	})

	it("labels one axis in one style, with only the decimals the step needs", () => {
		const usd = { style: "currency", currency: "USD" } as const
		expect([0, 50_000, 100_000].map(tickFormatter([0, 50_000, 100_000], usd, "en-US"))).toEqual(["$0", "$50K", "$100K"])
		expect([0, 2_500, 5_000].map(tickFormatter([0, 2_500, 5_000], undefined, "en-US"))).toEqual(["0", "2,500", "5,000"])
		expect([0, 0.25, 0.5].map(tickFormatter([0, 0.25, 0.5], undefined, "en-US"))).toEqual(["0", "0.25", "0.5"])
		expect([0, 0.01, 0.02].map(tickFormatter([0, 0.01, 0.02], { style: "percent" }, "en-US"))).toEqual(["0%", "1%", "2%"])
		expect([0, 1_000_000, 1_500_000].map(tickFormatter([0, 500_000, 1_000_000, 1_500_000], { style: "currency", currency: "EUR" }, "en-US"))).toEqual(["€0", "€1M", "€1.5M"])
		// the unit once, on the top tick
		expect([0, 200, 400].map(tickFormatter([0, 200, 400], { style: "unit", unit: "millisecond" }, "en-US"))).toEqual(["0", "200", "400 ms"])
	})

	it("writes dates for ticks and in full", () => {
		expect(formatTick(Date.UTC(2026, 10, 30), "day", "en-US")).toBe("Nov 30")
		expect(formatTick(Date.UTC(2027, 0, 1), "month", "en-US")).toBe("Jan 2027")
		expect(formatTime(Date.UTC(2026, 10, 1), "month", "en-US")).toBe("November 2026")
		expect(formatTime(Date.UTC(2026, 9, 1), "quarter", "en-US")).toBe("Q4 2026")
	})
})

describe("chart layout", () => {
	const series: ReadonlyArray<ChartSeries> = [
		{ id: "a", label: "A", points: [{ x: "Mon", y: 10 }, { x: "Tue", y: -4 }, { x: "Wed", y: null }] },
		{ id: "b", label: "B", points: [{ x: "Tue", y: 3 }, { x: "Thu", y: 8 }] },
	]

	it("puts every series on one list of x keys, in order of first appearance", () => {
		const layout = chartLayout({ type: "line", label: "x", series }, 600, [])
		expect(layout.keys).toEqual(["Mon", "Tue", "Wed", "Thu"])
		expect(layout.values[1]).toEqual([null, 3, null, 8])
	})

	it("keeps a hidden series' color slot and drops it from the scale", () => {
		const shown = chartLayout({ type: "bar", label: "x", series }, 600, ["a"])
		expect(shown.marks.map((m) => m.index)).toEqual([1])
		expect(shown.yTicks.at(0)?.label).toBe("0")
	})

	it("holds zero for bars and areas, and a line can leave it", () => {
		const high: ReadonlyArray<ChartSeries> = [{ id: "a", label: "A", points: [{ x: 1, y: 3_800 }, { x: 2, y: 4_200 }] }]
		expect(chartLayout({ type: "line", label: "x", series: high, zero: false }, 600, []).yTicks[0]?.label).not.toBe("0")
		expect(chartLayout({ type: "bar", label: "x", series: high, zero: false }, 600, []).yTicks[0]?.label).toBe("0")
	})

	it("never lets category labels overlap", () => {
		const many: ReadonlyArray<ChartSeries> = [{ id: "a", label: "A", points: Array.from({ length: 90 }, (_, i) => ({ x: `Category number ${i}`, y: i })) }]
		const layout = chartLayout({ type: "bar", label: "x", series: many }, 320, [])
		const ticks = layout.xTicks
		for (let i = 1; i < ticks.length; i++) expect((ticks[i]?.at ?? 0) - (ticks[i - 1]?.at ?? 0)).toBeGreaterThan(20)
	})
})

describe("parts of a whole", () => {
	it("folds the smallest slices past eight into Other, and counts negatives as none", () => {
		const data = Array.from({ length: 10 }, (_, i) => ({ id: `s${i}`, label: `S${i}`, value: 10 - i }))
		const slices = pieSlices(data)
		expect(slices).toHaveLength(8)
		expect(slices.at(-1)).toMatchObject({ id: "other", value: 3 + 2 + 1 })
		expect(pieSlices([{ id: "a", label: "A", value: -4 }])[0]?.value).toBe(0)
	})

	it("reads each funnel step against the first and the one before", () => {
		const rates = funnelRates([{ id: "a", label: "A", value: 200 }, { id: "b", label: "B", value: 50 }, { id: "c", label: "C", value: 10 }])
		expect(rates.map((r) => r.ofFirst)).toEqual([1, 0.25, 0.05])
		expect(rates.map((r) => r.fromBefore)).toEqual([1, 0.25, 0.2])
		expect(funnelRates([{ id: "a", label: "A", value: 0 }, { id: "b", label: "B", value: 5 }])[1]?.ofFirst).toBe(0)
	})

	it("shades heatmap days by the spread of the busy ones", () => {
		const levels = heatLevels([0, 0, 1, 2, 3, 4, 5, 6, 7, 8])
		expect(levelOf(0, levels)).toBe(0)
		expect(levelOf(1, levels)).toBe(1)
		expect(levelOf(8, levels)).toBe(4)
		expect(heatLevels([0, 0])).toEqual([1, 2, 3])
	})
})

it("draws a smooth line through every point without overshooting", () => {
	const d = monotonePath([[0, 10], [10, 0], [20, 0], [30, 10]])
	expect(d.startsWith("M0,10")).toBe(true)
	// the flat stretch stays flat: both control points sit on y = 0
	expect(d).toContain("C13.3,0,16.7,0,20,0")
})
