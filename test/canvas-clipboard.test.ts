import { describe, expect, it } from "vitest"
import { layersHtml, layersJson, readPaste } from "../src/canvas/Clipboard.ts"
import { clipboardWith } from "../src/canvas/Editor.ts"
import type { Shape } from "../src/canvas/Scene.ts"

const card: Shape = { id: "c", kind: "rect", name: "Card \"A\" <1>", parent: null, x: 0, y: 0, w: 100, h: 60, fills: [{ id: "f", color: "#FFFFFF" }] }

describe("layers on the system clipboard", () => {
	it("reads layers back from the HTML, whatever the text says", () => {
		const html = layersHtml([card], "<svg></svg>")
		expect(html).toContain("<svg></svg>")
		expect(readPaste({ html, text: "something else" })).toEqual({ _tag: "Layers", shapes: [card] })
	})

	it("reads layers from JSON text when there's no HTML", () => {
		expect(readPaste({ html: "", text: layersJson([card]) })).toEqual({ _tag: "Layers", shapes: [card] })
	})

	it("takes other text as text, and nothing as nothing", () => {
		expect(readPaste({ html: "<p>Hi</p>", text: " Hello\r\nthere " })).toEqual({ _tag: "Text", text: "Hello\nthere" })
		expect(readPaste({ html: "", text: "{ not layers" })).toEqual({ _tag: "Text", text: "{ not layers" })
		expect(readPaste({ html: "", text: "  " })).toBeNull()
	})

	it("pastes the canvas's own copy when the system clipboard holds the same layers", () => {
		const own = { shapes: [card], pastes: 2 }
		expect(clipboardWith(own, [card])).toBe(own)
		expect(clipboardWith(own, undefined)).toBe(own)
		expect(clipboardWith(own, [{ ...card, id: "d" }])).toEqual({ shapes: [{ ...card, id: "d" }], pastes: 0 })
	})
})
