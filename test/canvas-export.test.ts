import { describe, expect, it } from "vitest"
import { exportBounds, sceneToSvg, svgFileUrl } from "../src/canvas/Export.ts"
import type { Shape } from "../src/canvas/Scene.ts"

const shapes: ReadonlyArray<Shape> = [
	{ id: "f", kind: "frame", name: "Home", parent: null, x: 0, y: 0, w: 200, h: 100, clip: true, radius: 12, fills: [{ id: "a", color: "#FFFFFF" }, { id: "b", color: "#5B5BD6", opacity: 0.5 }], strokes: [{ id: "s", color: "#E4E4E7" }], strokeWidth: 2 },
	{ id: "c", kind: "rect", name: "Card", parent: "f", x: 150, y: 50, w: 100, h: 100, radius: 999, fills: [{ id: "c", color: "#F5A524" }], effects: [{ id: "e", kind: "drop-shadow", x: 0, y: 4, blur: 8, spread: 0, color: "#00000040" }] },
	{ id: "t", kind: "text", name: "Title", parent: "f", x: 16, y: 16, w: 160, h: 24, text: "Today", fills: [{ id: "t", color: "#18181B" }], font: { family: "Inter", size: 20, weight: 700, lineHeight: 1.2, letterSpacing: -0.4, align: "left" } },
]

describe("exporting a design", () => {
	const svg = sceneToSvg(shapes, { sketch: false, look: "design", background: null, padding: 0 })!.svg

	it("covers the frame alone, with no name above it", () => {
		expect(exportBounds(shapes, undefined, "design")).toEqual({ x: 0, y: 0, w: 200, h: 100 })
		expect(svg).toContain(`viewBox="0 0 200 100"`)
		expect(svg).not.toContain(">Home<")
	})

	it("stacks every fill, draws the stroke inside, rounds the corners and clips the children", () => {
		expect(svg).toContain(`rx="12" fill="rgb(255 255 255 / 1)"/><rect x="0" y="0" width="200" height="100" rx="12" fill="rgb(91 91 214 / 0.5)"`)
		expect(svg).toContain(`<rect x="1" y="1" width="198" height="98" rx="11" fill="none" stroke="rgb(228 228 231 / 1)" stroke-width="2"`)
		expect(svg).toContain(`<clipPath id="clip-`)
		// a pill's radius stops at half its side
		expect(svg).toContain(`rx="50" fill="rgb(245 165 36 / 1)"`)
	})

	it("keeps shadows and type", () => {
		expect(svg).toContain("<feDropShadow")
		expect(svg).toContain(`font-weight="700" letter-spacing="-0.4"`)
	})
})

describe("an SVG as a file", () => {
	it("encodes the document as base64, text beyond ASCII included", () => {
		const svg = "<svg>é ✓</svg>"
		expect(svgFileUrl(svg)).toBe(`data:image/svg+xml;base64,${Buffer.from(svg, "utf8").toString("base64")}`)
	})
})
