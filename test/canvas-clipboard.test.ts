import { describe, expect, it } from "vitest"
import { layersHtml, layersJson, readPaste } from "../src/canvas/Clipboard.ts"
import { canvasState, clipboardWith, copyShapes, pasteCanvas } from "../src/canvas/Editor.ts"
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

	it("pastes in place, and into a selected frame with room, where the layers sat in their old one", () => {
		const a: Shape = { id: "a", kind: "frame", name: "A", parent: null, x: 0, y: 0, w: 400, h: 400 }
		const b: Shape = { id: "b", kind: "frame", name: "B", parent: null, x: 500, y: 0, w: 400, h: 400 }
		const small: Shape = { id: "s", kind: "frame", name: "S", parent: null, x: 0, y: 500, w: 50, h: 50 }
		const dot: Shape = { ...card, id: "d", parent: "a", x: 40, y: 30 }
		const state = { ...canvasState([a, b, small, dot]), selection: ["d"] }
		const clip = copyShapes(state.shapes, ["d"])
		const here = pasteCanvas(state, clip, "p").canvas
		expect(here.shapes.at(-1)).toMatchObject({ parent: "a", x: 40, y: 30 })
		const there = pasteCanvas({ ...state, selection: ["b"] }, clip, "p").canvas
		expect(there.shapes.at(-1)).toMatchObject({ parent: "b", x: 540, y: 30 })
		// a frame smaller than the copy doesn't take it: it lands where it was
		const kept = pasteCanvas({ ...state, selection: ["s"] }, clip, "p").canvas
		expect(kept.shapes.at(-1)).toMatchObject({ parent: "a", x: 40, y: 30 })
		// room for it, but not where it sat: the middle
		const mid: Shape = { ...small, id: "m", w: 120, h: 80 }
		const centred = pasteCanvas({ ...state, shapes: [...state.shapes, mid], selection: ["m"] }, clip, "p").canvas
		expect(centred.shapes.at(-1)).toMatchObject({ parent: "m", x: 10, y: 510 })
	})
})
