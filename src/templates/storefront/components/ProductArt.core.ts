import { swatch } from "../domain/Shop.ts"
import type { Kind } from "../domain/Store.ts"

// The sample's product pictures as plain path data, with no host: a flat illustration of each kind in
// the chosen color, 400 by 500. Four views stand in for a photo set: the front, a close detail, an
// angle and a flat lay. Each shape is a path in final coordinates (rects and ellipses drawn as curves,
// the view's placement applied to the points), so the browser's SVG and a phone's path views draw the
// same picture. ./ProductArt.ts draws it in the browser, and ../native/screens/Bits.ts on a phone.

export type ArtView = "front" | "detail" | "angle" | "flat"
export const artViews: ReadonlyArray<ArtView> = ["front", "detail", "angle", "flat"]

const hex = (value: string) => {
	const n = Number.parseInt(value.slice(1), 16)
	return [(n >> 16) & 255, (n >> 8) & 255, n & 255] as const
}
const toHex = (rgb: ReadonlyArray<number>) => `#${rgb.map((c) => Math.round(Math.max(0, Math.min(255, c))).toString(16).padStart(2, "0")).join("")}`
/** `a` moved toward `b` by `t`. */
const mix = (a: string, b: string, t: number) => {
	const x = hex(a)
	const y = hex(b)
	return toHex(x.map((c, i) => c + (y[i]! - c) * t))
}
const luminance = (value: string) => {
	const [r, g, b] = hex(value)
	return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255
}

const paper = "#f3efe7"

/** The color behind a product: its own color, faded far toward paper. */
const backdrop = (color: string | null, view: ArtView = "front") => {
	const base = swatch(color)
	return view === "flat" ? mix(base, "#d9d2c4", 0.72) : mix(base, paper, luminance(base) > 0.75 ? 0.55 : 0.84)
}

interface Ink { readonly fill: string; readonly dark: string; readonly deep: string; readonly light: string; readonly line: string }
const inkOf = (color: string | null): Ink => {
	const fill = swatch(color)
	const bright = luminance(fill) > 0.6
	return { fill, dark: mix(fill, "#000000", 0.14), deep: mix(fill, "#000000", 0.28), light: mix(fill, "#ffffff", 0.22), line: bright ? mix(fill, "#000000", 0.32) : mix(fill, "#000000", 0.42) }
}

/** One shape of a picture: a filled area, or a line of `width`, at `opacity`. */
export interface ArtShape {
	readonly d: string
	readonly fill?: string
	readonly stroke?: string
	readonly width?: number
	readonly opacity?: number
}

const n = (x: number) => String(Math.round(x * 100) / 100)

// a quarter ellipse as one cubic curve: the handle's share of the radius
const K = 0.5523

/** An ellipse as four curves. */
const ellipsePath = (cx: number, cy: number, rx: number, ry: number) =>
	`M${n(cx + rx)} ${n(cy)} C${n(cx + rx)} ${n(cy + K * ry)} ${n(cx + K * rx)} ${n(cy + ry)} ${n(cx)} ${n(cy + ry)} ` +
	`C${n(cx - K * rx)} ${n(cy + ry)} ${n(cx - rx)} ${n(cy + K * ry)} ${n(cx - rx)} ${n(cy)} ` +
	`C${n(cx - rx)} ${n(cy - K * ry)} ${n(cx - K * rx)} ${n(cy - ry)} ${n(cx)} ${n(cy - ry)} ` +
	`C${n(cx + K * rx)} ${n(cy - ry)} ${n(cx + rx)} ${n(cy - K * ry)} ${n(cx + rx)} ${n(cy)} Z`

/** A rectangle with corners of radius `r`. */
const rectPath = (x: number, y: number, w: number, h: number, r: number) => {
	const k = r * (1 - K)
	return r === 0
		? `M${n(x)} ${n(y)} L${n(x + w)} ${n(y)} L${n(x + w)} ${n(y + h)} L${n(x)} ${n(y + h)} Z`
		: `M${n(x + r)} ${n(y)} L${n(x + w - r)} ${n(y)} C${n(x + w - k)} ${n(y)} ${n(x + w)} ${n(y + k)} ${n(x + w)} ${n(y + r)} ` +
			`L${n(x + w)} ${n(y + h - r)} C${n(x + w)} ${n(y + h - k)} ${n(x + w - k)} ${n(y + h)} ${n(x + w - r)} ${n(y + h)} ` +
			`L${n(x + r)} ${n(y + h)} C${n(x + k)} ${n(y + h)} ${n(x)} ${n(y + h - k)} ${n(x)} ${n(y + h - r)} ` +
			`L${n(x)} ${n(y + r)} C${n(x)} ${n(y + k)} ${n(x + k)} ${n(y)} ${n(x + r)} ${n(y)} Z`
}

const p = (d: string, fill: string, opacity?: number): ArtShape => (opacity === undefined ? { d, fill } : { d, fill, opacity })
const outline = (d: string, stroke: string, width = 3): ArtShape => ({ d, stroke, width })
const rect = (x: number, y: number, w: number, h: number, r: number, fill: string, opacity?: number) => p(rectPath(x, y, w, h, r), fill, opacity)
const ellipse = (cx: number, cy: number, rx: number, ry: number, fill: string, opacity?: number) => p(ellipsePath(cx, cy, rx, ry), fill, opacity)

const shapes = (kind: Kind, ink: Ink): ReadonlyArray<ArtShape> => {
	switch (kind) {
		case "tee":
			return [
				p("M128 150 L168 128 Q200 150 232 128 L272 150 L330 202 L298 238 L272 218 L272 392 Q200 400 128 392 L128 218 L102 238 L70 202 Z", ink.fill),
				p("M128 218 L128 392 Q150 395 168 396 L160 220 Z", ink.dark, 0.35),
				p("M70 202 L102 238 L128 218 L128 176 Z", ink.dark, 0.45),
				p("M330 202 L298 238 L272 218 L272 176 Z", ink.dark, 0.25),
				outline("M168 128 Q200 166 232 128", ink.line, 4),
				outline("M174 131 Q200 158 226 131", ink.deep, 2),
				outline("M132 382 Q200 390 268 382", ink.dark, 2),
			]
		case "sweater":
			return [
				p("M126 148 L168 126 Q200 146 232 126 L274 148 L318 192 L336 364 L302 370 L284 236 L282 392 Q200 400 118 392 L116 236 L98 370 L64 364 L82 192 Z", ink.fill),
				p("M118 366 Q200 374 282 366 L282 392 Q200 400 118 392 Z", ink.dark),
				p("M64 364 L98 370 L96 352 L66 346 Z", ink.dark),
				p("M336 364 L302 370 L304 352 L334 346 Z", ink.dark),
				p("M82 192 L116 236 L118 366 L126 150 Z", ink.dark, 0.3),
				outline("M168 126 Q200 160 232 126", ink.deep, 7),
				...[150, 175, 200, 225, 250].map((x) => outline(`M${x} 370 L${x} 392`, ink.deep, 1.5)),
			]
		case "beanie":
			return [
				p("M128 300 Q124 158 200 150 Q276 158 272 300 Z", ink.fill),
				p("M128 300 Q124 170 200 150 Q150 180 150 300 Z", ink.dark, 0.3),
				rect(112, 282, 176, 70, 14, ink.dark),
				...[130, 150, 170, 190, 210, 230, 250, 270].map((x) => outline(`M${x} 290 L${x} 344`, ink.deep, 3)),
				...[170, 200, 230].map((x) => outline(`M${x} 170 Q${x - 6} 230 ${x} 282`, ink.dark, 2)),
			]
		case "cap":
			return [
				p("M112 292 Q110 178 200 168 Q290 178 288 292 Z", ink.fill),
				p("M112 292 Q110 190 200 168 Q160 200 158 292 Z", ink.dark, 0.28),
				p("M98 292 Q200 330 332 300 Q346 322 306 334 Q200 350 92 308 Z", ink.dark),
				outline("M200 170 L200 292", ink.deep, 2),
				outline("M200 170 Q150 200 140 292", ink.deep, 1.5),
				outline("M200 170 Q250 200 260 292", ink.deep, 1.5),
				ellipse(200, 168, 8, 8, ink.deep),
			]
		case "tote":
			return [
				outline("M152 208 Q152 104 186 104 Q206 104 206 208", ink.dark, 12),
				outline("M194 208 Q194 104 228 104 Q248 104 248 208", ink.dark, 12),
				p("M116 204 L284 204 L296 404 L104 404 Z", ink.fill),
				p("M116 204 L150 204 L140 404 L104 404 Z", ink.dark, 0.28),
				p("M116 204 L284 204 L285 222 L115 222 Z", ink.dark, 0.45),
				outline("M110 392 L290 392", ink.dark, 2),
			]
		case "backpack":
			return [
				outline("M170 146 Q170 104 200 104 Q230 104 230 146", ink.deep, 10),
				rect(122, 136, 156, 276, 44, ink.fill),
				p("M122 180 Q122 136 166 136 L180 136 L170 412 L166 412 Q122 412 122 368 Z", ink.dark, 0.28),
				p("M122 196 Q200 228 278 196 L278 176 Q278 136 234 136 L166 136 Q122 136 122 176 Z", ink.dark),
				rect(146, 282, 108, 104, 20, ink.dark),
				outline("M156 300 L244 300", ink.deep, 3),
				rect(192, 206, 16, 40, 6, ink.deep),
			]
		case "mug":
			return [
				outline("M262 228 Q322 228 318 286 Q314 338 262 334", ink.dark, 18),
				p("M128 196 L272 196 L268 356 Q266 380 240 380 L160 380 Q134 380 132 356 Z", ink.fill),
				p("M128 196 L160 196 L162 380 Q134 380 132 356 Z", ink.dark, 0.3),
				ellipse(200, 196, 72, 14, ink.light),
				ellipse(200, 198, 62, 9, ink.deep, 0.6),
			]
		case "bottle":
			return [
				rect(168, 88, 64, 40, 10, ink.deep),
				rect(178, 124, 44, 26, 0, ink.dark),
				rect(152, 146, 96, 270, 34, ink.fill),
				p("M152 180 Q152 146 186 146 L188 146 L182 416 Q152 412 152 382 Z", ink.dark, 0.28),
				rect(212, 176, 10, 200, 5, ink.light, 0.55),
			]
		case "candle":
			return [
				outline("M200 192 L200 206", "#3a332b", 3),
				p("M200 160 Q214 178 200 192 Q186 178 200 160 Z", "#e9a23b"),
				p("M200 170 Q207 180 200 189 Q193 180 200 170 Z", "#fbe3a6"),
				p("M130 214 L270 214 L266 384 Q264 400 244 400 L156 400 Q136 400 134 384 Z", ink.fill),
				p("M130 214 L162 214 L160 400 L156 400 Q136 400 134 384 Z", ink.dark, 0.3),
				ellipse(200, 214, 70, 14, "#efe6d2"),
				outline(ellipsePath(200, 214, 70, 14), ink.dark, 4),
				rect(158, 282, 84, 56, 6, "#f6f1e6"),
				outline("M174 302 L226 302", "#8c8478", 3),
				outline("M182 318 L218 318", "#b9b1a3", 2),
			]
		case "vase":
			return [
				p("M176 124 L224 124 L222 168 Q300 226 286 318 Q272 404 200 408 Q128 404 114 318 Q100 226 178 168 Z", ink.fill),
				p("M176 124 L192 124 L192 168 Q130 230 140 318 Q148 392 200 408 Q128 404 114 318 Q100 226 178 168 Z", ink.dark, 0.28),
				ellipse(200, 124, 24, 6, ink.deep),
				outline("M246 230 Q270 280 258 340", ink.light, 4),
				outline("M200 124 Q196 84 214 54", "#5d6a45", 3),
				outline("M212 64 Q236 52 244 70 Q226 78 212 64 Z", "#5d6a45", 2),
			]
	}
}

/** Where a view puts the product: x' = a·x + c·y + e, y' = b·x + d·y + f. */
type Matrix = readonly [a: number, b: number, c: number, d: number, e: number, f: number]

const turn = (degrees: number, cx: number, cy: number, then: readonly [number, number]): Matrix => {
	const r = (degrees * Math.PI) / 180
	const cos = Math.cos(r)
	const sin = Math.sin(r)
	// rotate about (cx, cy) after moving by `then`
	const [tx, ty] = then
	return [cos, sin, -sin, cos, cx + (tx - cx) * cos - (ty - cy) * sin, cy + (tx - cx) * sin + (ty - cy) * cos]
}

const placement: Readonly<Record<ArtView, Matrix>> = {
	front: [1, 0, 0, 1, 0, 0],
	// a close look at the material, above the middle
	detail: [2.05, 0, 0, 2.05, -210, -230],
	angle: turn(-9, 200, 260, [6, 8]),
	flat: [0.8, 0, 0, 0.8, 40, 50],
}

/** Path data moved by a matrix: every command here is absolute M, L, Q, C or Z, so each pair is a point. */
const moved = (d: string, [a, b, c, dd, e, f]: Matrix) => {
	const out: Array<string> = []
	let pair: Array<number> = []
	for (const token of d.match(/[MLQCZ]|-?\d*\.?\d+/g) ?? []) {
		if (/[MLQCZ]/.test(token)) {
			out.push(token)
			continue
		}
		pair.push(Number(token))
		if (pair.length === 2) {
			const [x, y] = pair as [number, number]
			out.push(`${n(a * x + c * y + e)} ${n(b * x + dd * y + f)}`)
			pair = []
		}
	}
	return out.join(" ")
}

const scaleOf = ([a, b]: Matrix) => Math.hypot(a, b)

// the flat lay's cloth: a dot every 22 units
const dots = (() => {
	const out: Array<string> = []
	for (let y = 3; y < 500; y += 22) for (let x = 3; x < 400; x += 22) out.push(`M${x} ${y} L${x} ${y}`)
	return out.join(" ")
})()

/** A product's picture in one view: the backdrop, then the product's shapes, back to front. */
export const artScene = (kind: Kind, color: string | null, view: ArtView = "front"): ReadonlyArray<ArtShape> => {
	const m = placement[view]
	const scale = scaleOf(m)
	return [
		p("M0 0 L400 0 L400 500 L0 500 Z", backdrop(color, view)),
		...(view === "flat"
			? [{ d: dots, stroke: mix(swatch(color), "#000000", 0.25), width: 3.2, opacity: 0.22 }]
			: [ellipse(view === "angle" ? 214 : 200, 422, 128, 16, "#000000", 0.08)]),
		...shapes(kind, inkOf(color)).map((s) => ({ ...s, d: moved(s.d, m), ...(s.width === undefined ? {} : { width: s.width * scale }) })),
	]
}
