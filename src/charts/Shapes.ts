import type { ChartColor, ChartDatum } from "./Data.ts"
import { round } from "./Scale.ts"

// The shapes of a donut and a sparkline, and the series colors, with no host: the browser's charts
// and the phone's draw from these.

/**
 * The series colors as plain values, light and dark: the eight slots in their fixed order, the quiet
 * series, the grid and the axis. The browser's `chart` vars hold the same values; the first slot is
 * the default accent, which a theme's own accent replaces (`seriesColor`'s `accent`).
 */
export const chartPalette = {
	slots: [
		["#7a2248", "#dd90ae"],
		["#f47230", "#e76624"],
		["#00b894", "#00a888"],
		["#f2a600", "#d28e05"],
		["#257de0", "#338ced"],
		["#008a17", "#0aac23"],
		["#6a4ce2", "#9887ef"],
		["#ec4647", "#eb6263"],
	],
	quiet: ["#c4c4cc", "#4b4b55"],
	grid: ["#ececef", "#232327"],
	axis: ["#c9c9cf", "#45454d"],
} as const

/** A series' color in a scheme: its chosen slot, else its place in the list. The first slot is `accent` when given: the theme's. */
export const seriesColor = (chosen: ChartColor | undefined, index: number, scheme: "light" | "dark", accent?: string): string => {
	if (chosen === "quiet") return chartPalette.quiet[scheme === "dark" ? 1 : 0]
	const slot = ((chosen ?? index + 1) - 1) % chartPalette.slots.length
	if (slot === 0 && accent !== undefined) return accent
	const pair = chartPalette.slots[slot] ?? chartPalette.slots[0]
	return pair[scheme === "dark" ? 1 : 0]
}

const most = 8

/** The slices to draw: up to eight, the smallest past seven folded into Other. Negative values count as none. */
export const pieSlices = (data: ReadonlyArray<ChartDatum>): ReadonlyArray<ChartDatum & { readonly index: number }> => {
	const clean = data.map((d, index) => ({ ...d, value: Math.max(0, d.value), index }))
	if (clean.length <= most) return clean
	const ranked = [...clean].sort((a, b) => b.value - a.value)
	const kept = new Set(ranked.slice(0, most - 1).map((d) => d.id))
	const other = ranked.slice(most - 1).reduce((sum, d) => sum + d.value, 0)
	return [...clean.filter((d) => kept.has(d.id)), { id: "other", label: "Other", value: other, color: "quiet", index: most - 1 }]
}

/** A slice from angle `a0` to `a1` (radians, clockwise from twelve o'clock), with a hole of radius `inner`. */
export const arc = (cx: number, cy: number, r: number, inner: number, a0: number, a1: number): string => {
	const sweep = a1 - a0
	if (sweep >= Math.PI * 2 - 1e-6) {
		// a whole ring: two halves, since one arc can't start and end at the same point
		const mid = a0 + Math.PI
		return `${arc(cx, cy, r, inner, a0, mid)}${arc(cx, cy, r, inner, mid, a1)}`
	}
	const large = sweep > Math.PI ? 1 : 0
	const p = (radius: number, a: number) => `${round(cx + radius * Math.sin(a))},${round(cy - radius * Math.cos(a))}`
	return inner > 0
		? `M${p(r, a0)}A${r},${r} 0 ${large} 1 ${p(r, a1)}L${p(inner, a1)}A${inner},${inner} 0 ${large} 0 ${p(inner, a0)}Z`
		: `M${cx},${cy}L${p(r, a0)}A${r},${r} 0 ${large} 1 ${p(r, a1)}Z`
}

/** Each slice's start and end angle, in order, from the slices' values. Hidden ones take no room. */
export const sliceAngles = (values: ReadonlyArray<number>): ReadonlyArray<readonly [number, number]> => {
	const total = values.reduce((sum, v) => sum + Math.max(0, v), 0)
	let angle = 0
	return values.map((v) => {
		const a0 = angle
		angle += total === 0 ? 0 : (Math.max(0, v) / total) * Math.PI * 2
		return [a0, angle] as const
	})
}

export interface SparkShape {
	/** the line, in a `width` by `height` box; breaks at gaps */
	readonly d: string
	/** the line closed down to the bottom, for a soft fill */
	readonly area: string | undefined
	/** where each marked point sits, as [x, y] in the box */
	readonly last: readonly [number, number]
	readonly low: readonly [number, number]
	readonly high: readonly [number, number]
	readonly first: number
	readonly lastValue: number
	readonly lo: number
	readonly hi: number
}

/** A sparkline's line, fill and marked points in a box. Undefined when there's no reading at all. */
export const sparkShape = (values: ReadonlyArray<number | null>, width: number, height: number, area = false): SparkShape | undefined => {
	const present = values.map((v, i) => [i, v] as const).filter((p): p is readonly [number, number] => p[1] !== null && Number.isFinite(p[1]))
	if (present.length === 0) return undefined
	const ys = present.map(([, v]) => v)
	const lo = Math.min(...ys)
	const hi = Math.max(...ys)
	const n = values.length
	const xOf = (i: number) => (n <= 1 ? 0.5 : i / (n - 1)) * width
	const yOf = (v: number) => (hi === lo ? 0.5 : 1 - (v - lo) / (hi - lo)) * height
	let d = ""
	let run = 0
	values.forEach((v, i) => {
		if (v === null || !Number.isFinite(v)) {
			run = 0
			return
		}
		d += `${run === 0 ? "M" : "L"}${round(xOf(i))},${round(yOf(v))}`
		run++
	})
	const first = present[0] ?? [0, 0]
	const last = present[present.length - 1] ?? first
	const lowAt = present.find(([, v]) => v === lo) ?? first
	const highAt = present.find(([, v]) => v === hi) ?? first
	const at = ([i, v]: readonly [number, number]) => [xOf(i), yOf(v)] as const
	return {
		d,
		area: area && present.length > 1 ? `${d}L${round(xOf(last[0]))},${height}L${round(xOf(first[0]))},${height}Z` : undefined,
		last: at(last),
		low: at(lowAt),
		high: at(highAt),
		first: first[1],
		lastValue: last[1],
		lo,
		hi,
	}
}

/** Each step's share of the first, and its drop from the step before. */
export const funnelRates = (steps: ReadonlyArray<ChartDatum>) => {
	const first = steps[0]?.value ?? 0
	return steps.map((step, i) => {
		const before = i === 0 ? step.value : (steps[i - 1]?.value ?? 0)
		return { ...step, ofFirst: first > 0 ? step.value / first : 0, fromBefore: before > 0 ? step.value / before : 0 }
	})
}
