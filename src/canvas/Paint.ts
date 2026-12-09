import { parseHex, toCss, toHex } from "./Color.ts"
import type { Gradient, Paint } from "./Scene.ts"

// Paints as values: turn a color into a gradient and back, edit a gradient's stops and angle, and
// write one as CSS or as the line an SVG gradient runs along. Pure and host-free: the browser's
// canvas, the phone's and the SVG export draw a paint from the same numbers.

export type PaintKind = "solid" | "linear"

export const paintKind = (paint: Paint): PaintKind => (paint.gradient === undefined ? "solid" : "linear")

/** The color with no alpha: a gradient's default end fades the color out. */
const clear = (hex: string) => {
	const c = parseHex(hex)
	return c === null ? "#FFFFFF00" : toHex({ ...c, a: 0 })
}

/** The paint as a gradient: top to bottom, from its color to clear. A gradient stays as it is. */
export const toLinear = (paint: Paint): Paint =>
	paint.gradient !== undefined ? paint : { ...withoutToken(paint), gradient: { angle: 180, stops: [{ color: paint.color, at: 0 }, { color: clear(paint.color), at: 1 }] } }

/** The paint as one color: a gradient keeps its first stop. */
export const toSolid = (paint: Paint): Paint => {
	if (paint.gradient === undefined) return paint
	const { gradient: _gradient, ...rest } = paint
	return rest
}

const withoutToken = (paint: Paint): Paint => {
	const { token: _token, ...rest } = paint
	return rest
}

/** The stops from the start of the line to its end. */
export const sortedStops = (gradient: Gradient) => [...gradient.stops].sort((a, b) => a.at - b.at)

const withGradient = (paint: Paint, gradient: Gradient): Paint => {
	const stops = sortedStops(gradient)
	return { ...withoutToken(paint), color: stops[0]?.color ?? paint.color, gradient: { ...gradient, stops } }
}

/** The angle, kept within 0 to 359. */
export const withAngle = (paint: Paint, angle: number): Paint =>
	paint.gradient === undefined ? paint : withGradient(paint, { ...paint.gradient, angle: ((Math.round(angle) % 360) + 360) % 360 })

/** One stop's color; on a solid paint, its color. */
export const withStopColor = (paint: Paint, index: number, color: string): Paint =>
	paint.gradient === undefined
		? { ...withoutToken(paint), color }
		: withGradient(paint, { ...paint.gradient, stops: paint.gradient.stops.map((s, i) => (i === index ? { ...s, color } : s)) })

/** One stop moved along the line, from 0 to 1. */
export const withStopAt = (paint: Paint, index: number, at: number): Paint => {
	if (paint.gradient === undefined) return paint
	// the stops keep their order here, so a stop being dragged keeps its index
	const gradient = { ...paint.gradient, stops: paint.gradient.stops.map((s, i) => (i === index ? { ...s, at: Math.min(1, Math.max(0, at)) } : s)) }
	return { ...paint, color: sortedStops(gradient)[0]?.color ?? paint.color, gradient }
}

/** A stop added in the widest gap, colored as the gradient is there. */
export const addStop = (paint: Paint): Paint => {
	if (paint.gradient === undefined) return paint
	const stops = sortedStops(paint.gradient)
	let gap = 0, widest = -1
	for (let i = 1; i < stops.length; i++) {
		if (stops[i]!.at - stops[i - 1]!.at > widest) {
			widest = stops[i]!.at - stops[i - 1]!.at
			gap = i - 1
		}
	}
	const a = stops[gap]!, b = stops[gap + 1] ?? a
	return withGradient(paint, { ...paint.gradient, stops: [...stops, { color: a.color, at: (a.at + b.at) / 2 }] })
}

/** A stop taken out; a gradient keeps at least two. */
export const removeStop = (paint: Paint, index: number): Paint =>
	paint.gradient === undefined || paint.gradient.stops.length <= 2
		? paint
		: withGradient(paint, { ...paint.gradient, stops: paint.gradient.stops.filter((_, i) => i !== index) })

/** The paint as a CSS image, its opacity folded in: a flat color is a one-color gradient, so paints stack. */
export const paintImage = (paint: Paint, css: (hex: string, opacity?: number) => string = toCss): string => {
	const opacity = paint.opacity ?? 1
	if (paint.image !== undefined) return `url("${paint.image.replaceAll("\"", "%22")}")`
	if (paint.gradient === undefined) {
		const c = css(paint.color, opacity)
		return `linear-gradient(${c}, ${c})`
	}
	return `linear-gradient(${paint.gradient.angle}deg, ${sortedStops(paint.gradient).map((s) => `${css(s.color, opacity)} ${Math.round(s.at * 1000) / 10}%`).join(", ")})`
}

/**
 * Where a gradient runs in a box `w` by `h`, as CSS draws it: through the centre at the angle, long
 * enough that the corners land on its ends. For an SVG gradient in the box's own units.
 */
export const gradientLine = (angle: number, w: number, h: number) => {
	const r = (angle * Math.PI) / 180
	const dx = Math.sin(r), dy = -Math.cos(r)
	const half = (Math.abs(w * dx) + Math.abs(h * dy)) / 2
	// rounded, so a right angle gives whole ends rather than 1e-15 off them
	const r6 = (v: number) => Math.round(v * 1e6) / 1e6 + 0
	return { x1: r6(w / 2 - dx * half), y1: r6(h / 2 - dy * half), x2: r6(w / 2 + dx * half), y2: r6(h / 2 + dy * half) }
}
