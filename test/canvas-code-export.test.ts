import { describe, expect, it } from "vitest"
import { exportCode, pascal } from "../src/canvas/CodeExport.ts"
import type { Shape } from "../src/canvas/Scene.ts"

const font = { family: "Inter", size: 16, weight: 600, lineHeight: 1.4, letterSpacing: 0, align: "left" as const }
const page: ReadonlyArray<Shape> = [
	{ id: "card", kind: "frame", name: "Habit card", x: 100, y: 100, w: 320, h: 80, radius: 12, fills: [{ id: "f", color: "#FFFFFF", token: "color/surface" }], clip: true },
	{ id: "name", kind: "text", name: "Habit", parent: "card", x: 120, y: 110, w: 200, h: 22, text: "Morning <run>", font, fills: [{ id: "t", color: "#16181D", token: "color/ink" }] },
	{ id: "row", kind: "frame", name: "Days", parent: "card", x: 120, y: 140, w: 100, h: 20, layout: { direction: "row", gap: 4, padding: [0, 0, 0, 0], alignX: "start", alignY: "center" } },
	{ id: "d1", kind: "ellipse", name: "Day", parent: "row", x: 120, y: 140, w: 20, h: 20, fills: [{ id: "e", color: "#3355FF" }] },
	{ id: "tick", kind: "path", name: "Tick", parent: "card", x: 380, y: 120, w: 20, h: 20, path: { nodes: [{ x: 0, y: 10 }, { x: 8, y: 18 }, { x: 20, y: 0 }], closed: false }, strokes: [{ id: "s", color: "#00AA55" }], strokeWidth: 2 },
	{ id: "gone", kind: "rect", name: "Hidden", parent: "card", x: 0, y: 0, w: 1, h: 1, hidden: true },
]
const tokens = [{ name: "color/ink", value: "#16181D" }, { name: "color/surface", value: "#FFFFFF" }, { name: "color/unused", value: "#000000" }]

describe("code export", () => {
	it("writes a frame as an HTML page: layers placed in their frame, auto layout as flex, tokens declared, text escaped", () => {
		const out = exportCode(page, "card", "html", tokens)!
		expect(out.file).toBe("habit-card.html")
		expect(out.text).toContain(":root {\n  --color-ink: #16181D;\n  --color-surface: #FFFFFF;\n}")
		expect(out.text).not.toContain("--color-unused")
		expect(out.text).toMatch(/\.habit-card \{\n {2}position: relative;\n {2}width: 320px;/u)
		expect(out.text).toMatch(/\.habit \{\n {2}position: absolute;\n {2}left: 20px;\n {2}top: 10px;/u)
		expect(out.text).toContain("color: var(--color-ink);")
		expect(out.text).toMatch(/\.days \{[^}]*display: flex;[^}]*flex-direction: row;/u)
		expect(out.text).toMatch(/\.day \{\n {2}flex-shrink: 0;/u)
		expect(out.text).toContain("<p class=\"habit\">Morning &lt;run&gt;</p>")
		expect(out.text).toMatch(/<div class="tick"><svg/u)
		expect(out.text).not.toContain("class=\"hidden\"")
		expect(out.text).toContain("overflow: hidden;")
	})

	it("writes a React component with inline styles", () => {
		const out = exportCode(page, "card", "react", tokens)!
		expect(out.file).toBe("HabitCard.tsx")
		expect(out.text).toMatch(/^export function HabitCard\(\) \{/u)
		expect(out.text).toContain("borderRadius: \"12px\"")
		expect(out.text).toContain("\"--color-ink\": \"#16181D\"")
		expect(out.text).toContain("{\"Morning <run>\"}")
	})

	it("exports a whole page under one frame, and names what can't start with a digit", () => {
		const out = exportCode(page, undefined, "html")!
		expect(out.text).toMatch(/\.page \{\n {2}position: relative;\n {2}width: 320px;/u)
		expect(pascal("2 column grid")).toBe("Layer2ColumnGrid")
		expect(exportCode([], undefined, "html")).toBe(null)
	})
})
