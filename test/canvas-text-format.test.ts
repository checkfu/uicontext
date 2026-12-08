import { describe, expect, it } from "vitest"
import { sceneToSvg } from "../src/canvas/Export.ts"
import type { Shape } from "../src/canvas/Scene.ts"
import { stepSize, textFormatOf, textFormatPatch } from "../src/canvas/TextFormat.ts"
import { CanvasViewportMessage, type CanvasViewportModel, type CanvasViewportProps, idle, reduce, showsTextBar } from "../src/canvas/Viewport.core.ts"

const text: Shape = {
	id: "t", kind: "text", name: "Title", parent: null, x: 0, y: 0, w: 200, h: 24, text: "Hello",
	fills: [{ id: "t-f", color: "#1E1E1E" }], font: { family: "Inter", size: 16, weight: 400, lineHeight: 1.4, letterSpacing: 0, align: "left" },
}

describe("text format", () => {
	it("reads what a layer looks like", () => {
		expect(textFormatOf(text)).toEqual({ family: "Inter", size: 16, bold: false, italic: false, underline: false, align: "left", color: "#1E1E1E" })
	})

	it("toggles bold, italic and underline, and changes nothing twice", () => {
		expect(textFormatPatch(text, { _tag: "Bold" })?.font?.weight).toBe(700)
		expect(textFormatPatch({ ...text, font: { ...text.font!, weight: 700 } }, { _tag: "Bold" })?.font?.weight).toBe(400)
		expect(textFormatPatch(text, { _tag: "Italic" })?.font?.italic).toBe(true)
		expect(textFormatPatch(text, { _tag: "Underline" })?.font?.decoration).toBe("underline")
		expect(textFormatPatch(text, { _tag: "Align", align: "left" })).toBe(null)
		expect(textFormatPatch(text, { _tag: "Family", family: "Inter" })).toBe(null)
	})

	it("steps the size along the sizes designers use", () => {
		expect(stepSize(16, 1)).toBe(18)
		expect(stepSize(15, -1)).toBe(14)
		expect(stepSize(8, -1)).toBe(7)
		expect(stepSize(1, -1)).toBe(1)
		expect(stepSize(128, 1)).toBe(160)
	})

	it("colors the paint on top, or adds one", () => {
		expect(textFormatPatch(text, { _tag: "Color", color: "#E5484D" })?.fills).toEqual([{ id: "t-f", color: "#E5484D" }])
		expect(textFormatPatch({ ...text, fills: [] }, { _tag: "Color", color: "#E5484D" })?.fills).toEqual([{ id: "t-fill", color: "#E5484D" }])
		expect(textFormatPatch(text, { _tag: "Color", color: "#1e1e1e" })).toBe(null)
	})

	it("exports italic and underlined text", () => {
		const svg = sceneToSvg([{ ...text, font: { ...text.font!, italic: true, decoration: "underline" } }], { sketch: false, look: "design", background: null })?.svg
		expect(svg).toContain(`font-style="italic"`)
		expect(svg).toContain(`text-decoration="underline"`)
	})
})

describe("the text bar on the canvas", () => {
	const props: CanvasViewportProps = { label: "Page", shapes: [text], selection: ["t"], tool: "select" }
	const editing: CanvasViewportModel = {
		camera: { x: 0, y: 0, zoom: 1 }, size: { w: 800, h: 600 }, gesture: idle, hover: null, pointer: null, space: false, alt: false, scope: null,
		editing: "t", draft: "Hello there", holdDraft: false, revealed: null, pendingReveal: null, trail: [], nonce: "n", counter: 0,
	}

	it("shows over text on a design canvas, and on a board only when asked", () => {
		expect(showsTextBar(props, text)).toBe(true)
		expect(showsTextBar({ ...props, sketch: true }, text)).toBe(false)
		expect(showsTextBar({ ...props, sketch: true, textBar: true }, text)).toBe(true)
		expect(showsTextBar({ ...props, can: ["comment"] }, text)).toBe(false)
	})

	it("keeps the text open through a press on the bar, then formats it", () => {
		const held = reduce(props, editing, CanvasViewportMessage.PressedTextBar())
		const blurred = reduce(props, held.model, CanvasViewportMessage.FinishedDraft())
		expect(blurred.model.editing).toBe("t")
		expect(blurred.events).toEqual([])
		const picked = reduce(props, blurred.model, CanvasViewportMessage.PickedTextFormat({ action: { _tag: "Italic" } }))
		expect(picked.model).toMatchObject({ editing: "t", draft: "Hello there", holdDraft: false })
		expect(picked.events).toEqual([{ _tag: "RequestedChange", changes: [{ _tag: "Patch", patches: [{ id: "t", patch: { font: { ...text.font, italic: true } } }] }] }])
		// a blur that isn't the bar's finishes the text
		expect(reduce(props, picked.model, CanvasViewportMessage.FinishedDraft()).model.editing).toBe(null)
	})

	it("formats from the keyboard, and merges size steps into one undo", () => {
		const bold = reduce(props, editing, CanvasViewportMessage.PressedDraftKey({ key: "b", mod: true }))
		expect(bold.events[0]).toMatchObject({ _tag: "RequestedChange", changes: [{ patches: [{ patch: { font: { weight: 700 } } }] }] })
		const larger = reduce(props, editing, CanvasViewportMessage.PickedTextFormat({ action: { _tag: "Size", by: 1 } }))
		expect(larger.events[0]).toMatchObject({ group: "text-size-t" })
	})
})
