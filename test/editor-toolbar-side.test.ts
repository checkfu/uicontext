import { describe, expect, it } from "vitest"
import { TOOLBAR_GAP, toolbarSide } from "../src/EditorMount.ts"

// Where the selection toolbar goes: below the selection's last line, so it covers no words a person
// is about to read or press. Above only when the selection starts on the editor's first line and the
// editor's own margin above that line holds it; above after all when below is off the screen.

/** A text line whose top is `top`, 20px tall. */
const line = (top: number) => ({ top, bottom: top + 20 })
/** An editor whose first line of text starts 50px below its own top, on an 800px screen; its toolbar is 36px tall. */
const editor = { textTop: 140, editorTop: 90, height: 36, screenBottom: 800 }

describe("the selection toolbar's side", () => {
	it("is below a selection further down the page, though the lines above it are empty", () => {
		expect(toolbarSide({ ...editor, lines: [line(200), line(224)] })).toBe("below")
		// a selection on the screen's first line, where above would be off the screen
		expect(toolbarSide({ ...editor, textTop: 0, editorTop: 0, lines: [line(0)] })).toBe("below")
	})

	it("is above a selection on the editor's first line when the editor's own margin holds it", () => {
		expect(toolbarSide({ ...editor, lines: [line(140), line(164)] })).toBe("above")
		// the margin ends exactly where the toolbar and its gap begin
		expect(toolbarSide({ ...editor, editorTop: 140 - TOOLBAR_GAP - editor.height, lines: [line(140)] })).toBe("above")
	})

	it("is below a selection on the first line whose margin above holds no toolbar, and one further down however much room is above it", () => {
		expect(toolbarSide({ ...editor, editorTop: 100, lines: [line(140)] })).toBe("below")
		expect(toolbarSide({ ...editor, editorTop: 0, lines: [line(400)] })).toBe("below")
	})

	it("goes above after all when below is off the screen and above is on it", () => {
		expect(toolbarSide({ ...editor, lines: [line(760)] })).toBe("above")
		// the last line's bottom and the toolbar end exactly at the screen's bottom
		expect(toolbarSide({ ...editor, lines: [line(736)] })).toBe("below")
	})

	it("stays below where neither side is on the screen, and with no lines to place it by", () => {
		expect(toolbarSide({ ...editor, textTop: 0, editorTop: 0, screenBottom: 60, lines: [line(30)] })).toBe("below")
		expect(toolbarSide({ ...editor, lines: [] })).toBe("below")
	})
})
