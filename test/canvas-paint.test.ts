import { Schema } from "effect"
import { describe, expect, it } from "vitest"
import { sceneToSvg } from "../src/canvas/Export.ts"
import { addStop, angularWedges, colorAt, gradientLine, paintImage, paintKind, removeStop, toGradient, toLinear, toSolid, withAngle, withStopAt, withStopColor } from "../src/canvas/Paint.ts"
import { svgToPdf } from "../src/canvas/VectorPdf.ts"
import { Paint, type Shape } from "../src/canvas/Scene.ts"

const solid: Paint = { id: "p", color: "#3D7EFF", token: "color/accent" }
const css = (hex: string, opacity = 1) => `${hex}@${opacity}`

describe("paint", () => {
	it("turns a color into a gradient that fades it out, and back", () => {
		const linear = toLinear(solid)
		expect(linear.token).toBeUndefined()
		expect(linear.gradient).toEqual({ angle: 180, stops: [{ color: "#3D7EFF", at: 0 }, { color: "#3D7EFF00", at: 1 }] })
		expect(toSolid(linear)).toEqual({ id: "p", color: "#3D7EFF" })
		expect(Schema.decodeUnknownSync(Paint)(linear)).toEqual(linear)
	})

	it("edits stops and the angle, keeping the flat color as the first stop", () => {
		const linear = toLinear(solid)
		expect(withAngle(linear, -90).gradient?.angle).toBe(270)
		expect(withStopColor(linear, 0, "#FF0000").color).toBe("#FF0000")
		const moved = withStopAt(linear, 1, -2)
		expect(moved.gradient?.stops[1]).toEqual({ color: "#3D7EFF00", at: 0 })
		const three = addStop(linear)
		expect(three.gradient?.stops.map((s) => s.at)).toEqual([0, 0.5, 1])
		expect(removeStop(three, 1).gradient?.stops).toHaveLength(2)
		expect(removeStop(linear, 0)).toBe(linear)
	})

	it("writes a paint as a CSS image, its opacity folded into each stop", () => {
		expect(paintImage({ id: "a", color: "#111111", opacity: 0.5 }, css)).toBe("linear-gradient(#111111@0.5, #111111@0.5)")
		const g: Paint = { id: "b", color: "#000000", gradient: { angle: 90, stops: [{ color: "#FFFFFF", at: 1 }, { color: "#000000", at: 0 }] } }
		expect(paintImage(g, css)).toBe("linear-gradient(90deg, #000000@1 0%, #FFFFFF@1 100%)")
	})

	it("runs an SVG gradient corner to corner as CSS does", () => {
		expect(gradientLine(180, 100, 50)).toEqual({ x1: 50, y1: 0, x2: 50, y2: 50 })
		const l = gradientLine(90, 100, 50)
		expect([l.x1, l.x2]).toEqual([0, 100])
		const rect: Shape = { id: "r", kind: "rect", name: "Card", parent: null, x: 0, y: 0, w: 100, h: 50, fills: [toLinear({ id: "f", color: "#FF0000" })] }
		const svg = sceneToSvg([rect], { sketch: false, look: "design", background: null })?.svg
		expect(svg).toContain("<linearGradient")
		expect(svg).toMatch(/fill="url\(#paint-\d+\)"/u)
	})
	it("has radial and angular gradients, kept through a change of kind, as CSS, SVG and PDF draw them", () => {
		const radial = toGradient(solid, "radial")
		expect(paintKind(radial)).toBe("radial")
		const angular = toGradient(radial, "angular")
		expect(angular.gradient).toEqual({ kind: "angular", angle: 180, stops: radial.gradient!.stops })
		expect(toGradient(angular, "linear").gradient).toEqual(toLinear(solid).gradient)
		expect(Schema.decodeUnknownSync(Paint)(angular)).toEqual(angular)
		expect(paintImage(radial, css)).toBe("radial-gradient(closest-side, #3D7EFF@1 0%, #3D7EFF00@1 100%)")
		expect(paintImage({ ...angular, gradient: { ...angular.gradient!, angle: 90 } }, css)).toBe("conic-gradient(from 90deg, #3D7EFF@1 0%, #3D7EFF00@1 100%)")
		// halfway along, halfway between the stops
		expect(colorAt({ angle: 0, stops: [{ color: "#000000", at: 0 }, { color: "#FFFFFF", at: 1 }] }, 0.5)).toBe("#808080")
		// wedges go round from the angle, the first starting straight up from the middle
		const wedges = angularWedges({ angle: 0, stops: [{ color: "#000000", at: 0 }, { color: "#FFFFFF", at: 1 }] }, 100, 100, 4)
		expect(wedges).toHaveLength(4)
		expect(wedges[0]!.d.startsWith("M50 50L50 -")).toBe(true)
		expect(wedges.map((w) => w.color)).toEqual(["#202020", "#606060", "#9F9F9F", "#DFDFDF"])

		const box = (fills: ReadonlyArray<Paint>): Shape => ({ id: "r", kind: "rect", name: "Card", parent: null, x: 0, y: 0, w: 100, h: 50, fills })
		const r = sceneToSvg([box([radial])], { sketch: false, look: "design", background: null })!.svg
		expect(r).toContain('<radialGradient id="paint-0" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="1" gradientTransform="matrix(50 0 0 25 50 25)">')
		const a = sceneToSvg([box([angular])], { sketch: false, look: "design", background: null })!.svg
		// its stops fade out: the wedges are masked by their opacities (below)
		expect(a).toMatch(/<pattern id="paint-0" patternUnits="userSpaceOnUse" x="0" y="0" width="100" height="50"><g mask="url\(#paint-0-fade\)">(<path d="[^"]+" fill="[^"]+"\/>){90}<\/g><\/pattern>/u)
		// the PDF: a shading between circles stretched to the ellipse; the wedges as shapes cut to the box
		const text = (b: Uint8Array) => Array.from(b, (c) => String.fromCharCode(c)).join("")
		expect(text(svgToPdf(r)!.bytes)).toMatch(/\/ShadingType 3 .*\/Coords \[11 11 0 11 11 1\]/u)
		expect(text(svgToPdf(r)!.bytes)).toMatch(/W n\n50 0 0 25 50 25 cm\n1 0 0 1 -11 -11 cm\n/u)
		expect(text(svgToPdf(a)!.bytes).match(/\nf\n/gu)?.length).toBeGreaterThanOrEqual(90)


		// see-through all over: opaque wedges lapped onto each other, faded together, so no seam or
		// darker lap shows between them; in the PDF, one transparency group drawn at that opacity
		const faded: Paint = { id: "w", color: "#FF0000", opacity: 0.6, gradient: { kind: "angular", angle: 0, stops: [{ color: "#FF0000", at: 0 }, { color: "#0000FF", at: 1 }] } }
		const f = sceneToSvg([box([faded])], { sketch: false, look: "design", background: null })!.svg
		expect(f).toMatch(/<pattern id="paint-0"[^>]*><g opacity="0.6">(<path d="[^"]+" fill="[^"]+"\/>){90}<\/g><\/pattern>/u)
		expect([...f.matchAll(/<path d="[^"]+" fill="([^"]+)"/gu)].every(([, fill]) => !/@0\.6|0\.6\)/u.test(fill!))).toBe(true)
		const pdf = text(svgToPdf(f)!.bytes)
		expect(pdf).toMatch(/\/GA0 gs\n\/Fm0 Do/u)
		expect(pdf).toMatch(/\/Subtype \/Form [^\n]*\/Group << \/S \/Transparency \/CS \/DeviceRGB >>/u)
		expect(pdf).toMatch(/\/GA0 << \/ca 0.6 \/CA 0.6 >>/u)

		// stops of different opacities: the same opaque, lapped wedges, through a mask of their opacities
		// drawn as gray wedges lapped the same way; in the PDF, a soft mask over the wedges as one group
		const fading: Paint = { id: "w", color: "#FF0000", gradient: { kind: "angular", angle: 0, stops: [{ color: "#FF0000", at: 0 }, { color: "#0000FF40", at: 1 }] } }
		const g = sceneToSvg([box([fading])], { sketch: false, look: "design", background: null })!.svg
		expect(g).toMatch(/<mask id="paint-0-fade" maskUnits="userSpaceOnUse" x="0" y="0" width="100" height="50">(<path d="[^"]+" fill="#[0-9A-F]{6}"\/>){90}<\/mask>/u)
		expect(g).toMatch(/<pattern id="paint-0"[^>]*><g mask="url\(#paint-0-fade\)">(<path d="[^"]+" fill="rgb\(\d+ \d+ \d+ \/ 1\)"\/>){90}<\/g><\/pattern>/u)
		const gp = text(svgToPdf(g)!.bytes)
		expect(gp).toMatch(/\/SM0 gs\n\/Fm0 Do/u)
		expect(gp).toMatch(/\/SM0 << \/SMask << \/Type \/Mask \/S \/Luminosity/u)
		// no wedge is drawn see-through
		expect(gp).not.toMatch(/\/GA\d+ gs\n[\d. ]+ rg/u)
	})
})
