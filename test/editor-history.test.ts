import { describe, expect, it } from "vitest"
import { type Block, sameWords } from "../src/Blocks.ts"
import { historyOnArrival } from "../src/EditorMount.ts"

// Undo and redo hold whole pages. What a document handed to the editor does to them is decided
// here: the reader's own save coming back is no step to undo, and someone else's saved words
// clear the history, so an undo never writes a page without them over what they saved.

const line = (id: string, text: string, extra: Partial<Block> = {}): Block => ({ id, type: "paragraph", content: text === "" ? [] : [{ text }], ...extra })
const todo = (id: string, text: string, checked = false): Block => ({ id, type: "todo", checked, content: [{ text }] })

describe("two documents that say the same words", () => {
	it("are the same however each writes them: ids, empty runs, a space at a line's end", () => {
		expect(sameWords([line("a", "Plan"), line("b", "")], [line("x", "Plan"), line("y", "", { content: [{ text: "" }] })])).toBe(true)
		expect(sameWords([line("a", "Plan ")], [line("a", "Plan")])).toBe(true)
		expect(sameWords([], [])).toBe(true)
	})

	it("differ in a line's kind, its words, how many lines, or what a line carries besides its text", () => {
		const page = [line("a", "Plan"), todo("b", "Ship"), line("c", "Under", { indent: 1 })]
		expect(sameWords(page, [page[0]!, line("b", "Ship"), page[2]!])).toBe(false)
		expect(sameWords(page, [line("a", "Plans"), ...page.slice(1)])).toBe(false)
		expect(sameWords(page, [...page, line("d", "More")])).toBe(false)
		expect(sameWords(page, [page[0]!, { ...todo("b", "Ship", true) }, page[2]!])).toBe(false)
		expect(sameWords(page, [page[0]!, page[1]!, line("c", "Under")])).toBe(false)
	})
})

describe("what an arriving document does to undo and redo", () => {
	it("clears them when someone else's change altered the words", () => {
		expect(historyOnArrival("replace", true)).toBe("Clear")
	})

	it("keeps them when the words are the same, or when the reader's own words come back", () => {
		// a save's echo with other ids, a stored picture in place of its preview
		expect(historyOnArrival("replace", false)).toBe("Keep")
		// a save the app wrote back its own way, under the change token it acknowledges
		expect(historyOnArrival("acknowledge", true)).toBe("Keep")
		expect(historyOnArrival("echo", false)).toBe("Keep")
	})
})
