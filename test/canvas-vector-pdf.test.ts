import { deflateSync, inflateSync } from "node:zlib"
import { describe, expect, it } from "vitest"
import { sceneToSvg } from "../src/canvas/Export.ts"
import type { Shape } from "../src/canvas/Scene.ts"
import { svgImages, svgToPdf } from "../src/canvas/VectorPdf.ts"

const font = { family: "Inter", size: 16, weight: 600, lineHeight: 1.4, letterSpacing: 0, align: "center" as const }
const page: ReadonlyArray<Shape> = [
	{ id: "card", kind: "frame", name: "Card", x: 0, y: 0, w: 320, h: 200, radius: 16, clip: true, fills: [{ id: "g", color: "#FF0000", gradient: { angle: 90, stops: [{ color: "#FF0000", at: 0 }, { color: "#00FF00", at: 0.5 }, { color: "#0000FF", at: 1 }] } }], effects: [{ id: "s", kind: "drop-shadow", x: 0, y: 4, blur: 12, spread: 0, color: "#00000033" }] },
	{ id: "title", kind: "text", name: "Title", parent: "card", x: 20, y: 20, w: 280, h: 24, text: "Morning run — 5 km (easy)\nKeep it up 🔥", font, fills: [{ id: "t", color: "#16181D" }] },
	{ id: "dot", kind: "ellipse", name: "Dot", parent: "card", x: 20, y: 120, w: 20, h: 20, fills: [{ id: "d", color: "#3355FF", opacity: 0.5 }], strokes: [{ id: "k", color: "#000000" }], strokeWidth: 2, dash: "dashed" },
	{ id: "tick", kind: "path", name: "Tick", parent: "card", x: 60, y: 120, w: 20, h: 20, path: { nodes: [{ x: 0, y: 10 }, { x: 8, y: 18, in: { x: -2, y: 0 } }, { x: 20, y: 0 }], closed: false }, strokes: [{ id: "s", color: "#00AA55" }], strokeWidth: 2 },
	{ id: "pic", kind: "image", name: "Photo", parent: "card", x: 200, y: 100, w: 80, h: 60, src: "data:image/png;base64,AAAA" },
]

const text = (bytes: Uint8Array) => Array.from(bytes, (b) => String.fromCharCode(b)).join("")

describe("vector PDF", () => {
	it("writes an export as shapes, gradients, clipping and selectable text, with pictures and their transparency", () => {
		const svg = sceneToSvg(page, { sketch: false, look: "design", background: "#FFFFFF", padding: 0 }, ["card"])!
		expect(svgImages(svg.svg)).toEqual(["data:image/png;base64,AAAA"])
		const pixels = { width: 2, height: 1, rgb: deflateSync(Uint8Array.from([255, 0, 0, 0, 0, 255])), alpha: deflateSync(Uint8Array.from([255, 128])) }
		const out = svgToPdf(svg.svg, new Map([["data:image/png;base64,AAAA", pixels]]))!
		const pdf = text(out.bytes)
		// a page the export's size, a pixel to the point
		expect(pdf).toContain(`/MediaBox [0 0 ${svg.w} ${svg.h}]`)
		// no picture of the page: the only image is the photo, with its alpha as a soft mask
		expect(pdf).not.toContain("/DCTDecode")
		expect(pdf.match(/\/Subtype \/Image/gu)).toHaveLength(2)
		expect(pdf).toContain("/SMask")
		// text is text, in the bold standard face; the em dash is the face's own, the flame has no glyph
		expect(pdf).toContain("/BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding")
		expect(pdf).toContain("(Morning run \x97 5 km \\(easy\\)) Tj")
		expect(pdf).toContain("(Keep it up ) Tj")
		expect(out.missing).toBe(1)
		// the gradient is a shading across three stops, cut to the card; the frame clips its layers
		expect(pdf).toMatch(/\/ShadingType 2 .*\/FunctionType 3 .*\/Bounds \[0\.5\]/u)
		expect(pdf).toMatch(/W n\n\/Sh0 sh/u)
		// the half-clear fill and the dashed stroke
		expect(pdf).toContain("/ca 0.5")
		expect(pdf).toMatch(/\[6 5\] 0 d/u)
		// the path's curve stays a curve
		expect(pdf).toMatch(/ c\n/u)
		// the content stream is the length it says, and each object starts where the table points
		const content = /<< \/Length (\d+) >>\nstream\n/u.exec(pdf)!
		expect(pdf.slice(content.index + content[0].length + Number(content[1]), content.index + content[0].length + Number(content[1]) + 10)).toBe("\nendstream")
		const offsets = [...pdf.matchAll(/^(\d{10}) 00000 n $/gmu)].map((m) => Number(m[1]))
		offsets.forEach((o, i) => expect(pdf.slice(o, o + `${i + 1} 0 obj`.length)).toBe(`${i + 1} 0 obj`))
		const start = Number(/startxref\n(\d+)/u.exec(pdf)![1])
		expect(pdf.slice(start, start + 4)).toBe("xref")
		// the picture's bytes go in as given
		expect(Array.from(inflateSync(pixels.alpha))).toEqual([255, 128])
	})

	it("draws what the fonts can't set as pictures when the host can, in line with the text", () => {
		const svg = sceneToSvg(page, { sketch: false, look: "design", background: "#FFFFFF", padding: 0 }, ["card"])!
		const runs: Array<{ text: string; color: string; size: number; weight: number }> = []
		const out = svgToPdf(svg.svg, new Map(), (run) => {
			runs.push({ text: run.text, color: run.color, size: run.size, weight: run.weight })
			return { image: { width: 4, height: 4, rgb: deflateSync(new Uint8Array(48)), alpha: deflateSync(new Uint8Array(16).fill(255)) }, width: 18, height: 20, top: 15 }
		})!
		const pdf = text(out.bytes)
		expect(runs).toEqual([{ text: "🔥", color: "rgb(22 24 29)", size: 16, weight: 600 }])
		expect(out.missing).toBe(0)
		// the words are still text; the flame is a picture, after them
		expect(pdf).toContain("(Keep it up ) Tj")
		const words = /1 0 0 -1 ([\d.]+) ([\d.]+) Tm\n\(Keep it up \) Tj/u.exec(pdf)!
		const placed = /18 0 0 -20 ([\d.]+) ([\d.]+) cm\n\/Im0 Do/u.exec(pdf)!
		expect(Number(placed[1])).toBeGreaterThan(Number(words[1]) + 60)
		expect(Number(placed[2]) - 20 + 15).toBeCloseTo(Number(words[2]), 1)
		expect(pdf).toContain("/Im0 ")
	})

	it("writes a board's sketched shapes and a dark export's turned colors", () => {
		const board: ReadonlyArray<Shape> = [
			{ id: "n", kind: "sticky", name: "Note", x: 0, y: 0, w: 200, h: 200, text: "Ship it", fills: [{ id: "f", color: "#FFE58F" }] },
			{ id: "r", kind: "rect", name: "Box", x: 240, y: 0, w: 100, h: 60, fills: [{ id: "f", color: "#FFFFFF" }], strokes: [{ id: "s", color: "#000000" }], fillStyle: "hachure" },
		]
		const light = svgToPdf(sceneToSvg(board, { sketch: true, background: "#FFFFFF" })!.svg)!
		expect(text(light.bytes)).toContain("(Ship it) Tj")
		const dark = text(svgToPdf(sceneToSvg(board, { sketch: true, background: "#FFFFFF", dark: true })!.svg)!.bytes)
		// black ink turns light in the dark export
		expect(dark).not.toMatch(/^0 0 0 RG$/mu)
		expect(dark).toMatch(/^0\.[89]\d* 0\.[89]\d* 0\.[89]\d* RG$/mu)
	})

	it("fades a gradient whose stops fade, through a soft mask of their opacities", () => {
		const fade: ReadonlyArray<Shape> = [{ id: "f", kind: "rect", name: "Fade", x: 0, y: 0, w: 100, h: 100, fills: [{ id: "b", color: "#0000FF" }, { id: "g", color: "#9B5CFF", gradient: { angle: 90, stops: [{ color: "#9B5CFF", at: 0 }, { color: "#9B5CFF00", at: 1 }] } }] }]
		const pdf = text(svgToPdf(sceneToSvg(fade, { sketch: false, look: "design", background: null, padding: 0 })!.svg)!.bytes)
		expect(pdf).toMatch(/\/SM0 << \/SMask << \/Type \/Mask \/S \/Luminosity \/G \d+ 0 R >> >>/u)
		expect(pdf).toContain("/ColorSpace /DeviceGray /Coords")
		expect(pdf).toContain("/C0 [1] /C1 [0]")
		expect(pdf).toMatch(/\/SM0 gs\n\/Sh0 sh/u)
	})

	it("places the host's picture of a blurred layer where the layer was, and keeps it sharp without one", () => {
		const blurred: ReadonlyArray<Shape> = [
			{ id: "bg", kind: "rect", name: "Glow", x: 40, y: 30, w: 100, h: 50, opacity: 0.5, fills: [{ id: "f", color: "#3355FF" }], effects: [{ id: "b", kind: "blur", x: 0, y: 0, blur: 16, spread: 0, color: "#000000" }] },
			{ id: "sharp", kind: "rect", name: "Sharp", x: 0, y: 0, w: 10, h: 10, fills: [{ id: "f", color: "#FF0000" }] },
		]
		const svg = sceneToSvg(blurred, { sketch: false, look: "design", background: "#FFFFFF", padding: 0 }, ["bg", "sharp"])!
		const picture = { image: { width: 4, height: 2, rgb: deflateSync(new Uint8Array(24)), alpha: deflateSync(new Uint8Array(8).fill(200)) }, x: -50, y: -25, w: 200, h: 100 }
		const pdf = text(svgToPdf(svg.svg, new Map(), undefined, [picture])!.bytes)
		// the picture, its box flipped into the page, at the layer's opacity; the blurred fill isn't drawn as a shape
		expect(pdf).toMatch(/\/GA\d gs\n200 0 0 -100 -50 75 cm\n\/Im0 Do/u)
		expect(pdf).toContain("/ca 0.5")
		expect(pdf).not.toContain("0.2 0.333 1 rg")
		expect(pdf).toContain("1 0 0 rg")
		// no picture from the host: the layer comes in sharp
		expect(text(svgToPdf(svg.svg)!.bytes)).toContain("0.2 0.333 1 rg")
	})

	it("says nothing for what isn't an SVG", () => {
		expect(svgToPdf("hello")).toBeNull()
	})
})
