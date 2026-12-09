import { describe, expect, it } from "vitest"
import { readPaste } from "../src/canvas/Clipboard.ts"
import { htmlToShapes, isHtmlLayout } from "../src/canvas/Html.ts"
import { mapToTokens, tokenMap } from "../src/templates/design-tool/domain/TokenMap.ts"
import { applyChanges } from "../src/canvas/Scene.ts"

// a card as a browser copies it: a <style> sheet, classes, a flex row, inline styles
const card = `<html><head><title>Plan card</title><style>
	.card { display: flex; flex-direction: column; gap: 12px; padding: 24px; width: 320px; background: #FFFFFF; border: 1px solid #E5E7EB; border-radius: 12px; box-shadow: 0 1px 2px rgba(0,0,0,.08) }
	.title { font-size: 20px; font-weight: 600; color: #16181D }
	.row { display: flex; gap: 8px; align-items: center }
	button.primary { background-color: #3d5afe; color: #fff; border: none; border-radius: 8px; padding: 8px 16px }
</style></head><body><div class="card"><h2 class="title">Pro plan</h2><p style="color: #5E6470; font-size: 14px">Everything in Free, plus <strong>streak history</strong>.</p>
<div class="row"><button class="primary">Upgrade</button><a href="#">Later</a></div><img src="https://example.com/a.png" alt="Badge" width="40" height="40"></div></body></html>`

describe("HTML and CSS as layers", () => {
	it("knows a styled piece of a page from copied words", () => {
		expect(isHtmlLayout(card)).toBe(true)
		expect(isHtmlLayout("<meta charset='utf-8'><span>Morning run</span>")).toBe(false)
	})

	it("makes frames in auto layout, text and images, styled as the CSS says", () => {
		const shapes = htmlToShapes(card)!
		const top = shapes[0]!
		expect(top).toMatchObject({ kind: "frame", name: "Plan card", parent: null, w: 320, radius: 12, fills: [{ color: "#FFFFFF" }], strokes: [{ color: "#E5E7EB" }], strokeWidth: 1, layout: { direction: "column", gap: 12, padding: [25, 25, 25, 25] } })
		expect(top.effects?.[0]).toMatchObject({ kind: "drop-shadow", y: 1, blur: 2 })
		const title = shapes.find((s) => s.text === "Pro plan")!
		expect(title).toMatchObject({ kind: "text", font: { size: 20, weight: 600 }, fills: [{ color: "#16181D" }] })
		// inline runs read as one text layer, the inherited color with them
		expect(shapes.find((s) => s.text === "Everything in Free, plus streak history.")).toMatchObject({ font: { size: 14 }, fills: [{ color: "#5E6470" }] })
		const row = shapes.find((s) => s.layout?.direction === "row")!
		expect(row.layout).toMatchObject({ gap: 8, alignY: "center" })
		const button = shapes.find((s) => s.name === "primary")!
		expect(button).toMatchObject({ kind: "frame", parent: row.id, radius: 8, fills: [{ color: "#3D5AFE" }], sizingW: "hug", layout: { padding: [8, 16, 8, 16] } })
		expect(button.strokes ?? []).toHaveLength(0)
		expect(shapes.find((s) => s.text === "Upgrade")!.parent).toBe(button.id)
		expect(shapes.find((s) => s.kind === "image")).toMatchObject({ name: "Badge", w: 40, h: 40, src: "https://example.com/a.png" })
		// laid out: the title above the paragraph, inside the padding
		const para = shapes.find((s) => s.text?.startsWith("Everything") === true)!
		expect(title.y).toBeGreaterThanOrEqual(top.y + 25)
		expect(para.y).toBeGreaterThan(title.y + title.h - 1)
	})

	it("is what a paste of a web page holds, from outside", () => {
		const pasted = readPaste({ html: card, text: "Pro plan" })
		expect(pasted).toMatchObject({ _tag: "Layers", outside: true, source: "HTML" })
		expect(readPaste({ html: "", text: card })).toMatchObject({ _tag: "Layers", source: "HTML" })
	})

	it("maps the import's values to the file's tokens and binds them", () => {
		const shapes = htmlToShapes(card)!
		const tokens = {
			colors: [{ name: "color/accent", light: "#3D5AFE", dark: "#7C8CFF" }, { name: "color/ink", light: "#16181D", dark: "#F4F5F7" }, { name: "color/muted", light: "#5E6470", dark: "#9CA3AF" }],
			numbers: [{ name: "radius/lg", value: 12 }, { name: "radius/md", value: 8 }, { name: "space/2", value: 8 }],
			text: [{ name: "text/title", size: 20, weight: 600, lineHeight: 1.3 }],
		}
		const map = tokenMap(shapes, [shapes[0]!.id], tokens, "light")
		const tokenOf = (field: string, value: string) => map.matches.find((m) => m.field === field && m.value === value)?.token
		expect(tokenOf("color", "#3D5AFE")).toBe("color/accent")
		expect(tokenOf("radius", "12")).toBe("radius/lg")
		expect(tokenOf("gap", "8")).toBe("space/2")
		expect(tokenOf("text", "20 / 600")).toBe("text/title")
		expect(map.loose).toBeGreaterThan(0)
		const after = applyChanges(shapes, mapToTokens(shapes, map.matches, tokens, "light"))
		const button = after.find((s) => s.name === "primary")!
		expect(button.fills?.[0]?.token).toBe("color/accent")
		expect(button.bindings).toMatchObject({ radius: "radius/md" })
		expect(after[0]!.bindings).toMatchObject({ radius: "radius/lg" })
		expect(after.find((s) => s.text === "Pro plan")!.bindings).toMatchObject({ text: "text/title" })
		// once bound, nothing is left to map
		expect(tokenMap(after, [after[0]!.id], tokens, "light").matches).toHaveLength(0)
	})
})
