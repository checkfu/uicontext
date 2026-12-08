import { Schema } from "effect"
import { describe, expect, it } from "vitest"
import { sceneToSvg } from "../src/canvas/Export.ts"
import { addStop, gradientLine, paintImage, removeStop, toLinear, toSolid, withAngle, withStopAt, withStopColor } from "../src/canvas/Paint.ts"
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
})
