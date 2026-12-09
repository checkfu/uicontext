import { describe, expect, it } from "vitest"
import { type Block, fromMarkdown, paragraph, plainText } from "../src/Blocks.ts"
import { keepWriting, wordsShown, writesBelow, writingActionsFor, writingKeepOptions } from "../src/domain/Writing.ts"
import { answeredWriter, askWriter, draftWriting, keptWriting, openWriter, revealWords, stopWriter, writerText } from "../src/templates/doc-workspace/domain/Writer.ts"

// Writing with AI in a page: which quick actions a prompt offers, where a kept answer goes, and the
// company brain's run (ask, stream, stop, keep) with its sample writer.

const ids = () => {
	let n = 0
	return () => `n${n++}`
}
const page: ReadonlyArray<Block> = [paragraph("a", "First line."), { ...paragraph("b", "Second line."), type: "bulleted" }, { ...paragraph("c", "Nested."), type: "bulleted", indent: 1 }, paragraph("d", "Last.")]
const texts = (blocks: ReadonlyArray<Block>) => blocks.map((b) => plainText(b.content))

describe("writing actions", () => {
	it("offers rewrites only over picked text", () => {
		expect(writingActionsFor(true).some((a) => a.id === "shorter")).toBe(true)
		expect(writingActionsFor(false).map((a) => a.id)).toEqual(["summarize", "actions", "continue", "brainstorm"])
	})

	it("keeps a rewrite in place or below, and an answer that adds only below", () => {
		expect(writingKeepOptions("shorter", true).map((o) => o.id)).toEqual(["replace", "below"])
		expect(writingKeepOptions("summarize", true).map((o) => o.id)).toEqual(["below"])
		expect(writingKeepOptions(null, false).map((o) => o.id)).toEqual(["below"])
		expect(writesBelow("translate:French", true)).toBe(false)
	})

	it("replaces the picked text with the answer", () => {
		const range = { anchor: { block: "a", offset: 0 }, focus: { block: "a", offset: 11 } }
		expect(texts(keepWriting(page, range, "Shorter.", "replace", ids()))).toEqual(["Shorter.", "Second line.", "Nested.", "Last."])
	})

	it("puts an answer below the picked block and what's nested under it", () => {
		const range = { anchor: { block: "b", offset: 0 }, focus: { block: "b", offset: 3 } }
		const kept = keepWriting(page, range, "- [ ] Do it\n- [ ] Ship it", "below", ids())
		expect(texts(kept)).toEqual(["First line.", "Second line.", "Nested.", "Do it", "Ship it", "Last."])
		expect(kept.slice(3, 5).map((b) => b.type)).toEqual(["todo", "todo"])
	})

	it("shows an answer a few words at a time", () => {
		expect(wordsShown("one two three four", 2)).toBe("one two")
		expect(wordsShown("one two", 9)).toBe("one two")
	})
})

describe("company brain: Ask AI", () => {
	const range = { anchor: { block: "a", offset: 0 }, focus: { block: "a", offset: 11 } }

	it("drops a late answer and streams the current one to a proposal", () => {
		const open = openWriter(null, range, "First line.", true)
		const asked = askWriter(open, "", "shorter")
		expect(answeredWriter(asked, asked.run - 1, "late")).toBeNull()
		let w = answeredWriter(asked, asked.run, "one two three four five six seven")!
		expect(w.status).toBe("streaming")
		w = revealWords(w, w.run)!
		expect(writerText(w)).toBe("one two three")
		w = revealWords(revealWords(w, w.run)!, w.run)!
		expect(w.status).toBe("proposed")
		expect(writerText(w)).toBe("one two three four five six seven")
	})

	it("stops: nothing while waiting, what came while streaming", () => {
		const asked = askWriter(openWriter(null, range, "x", true), "", "improve")
		expect(stopWriter(asked).status).toBe("idle")
		const streaming = revealWords(answeredWriter(asked, asked.run, "a b c d e f g h")!, asked.run)!
		expect(stopWriter(streaming)).toMatchObject({ status: "proposed", answer: "a b c" })
	})

	it("keeps with ids the page doesn't have", () => {
		const w = { ...openWriter(null, range, "First line.", true), status: "proposed" as const, answer: "One.\n\nTwo." }
		const kept = keptWriting(page, w, "below", 0)
		expect(new Set(kept.map((b) => b.id)).size).toBe(kept.length)
		expect(texts(kept).slice(0, 3)).toEqual(["First line.", "One.", "Two."])
	})

	it("writes Markdown the editor reads", () => {
		const text = "Due to the fact that the launch slipped, we will need to tell sales. Ana should update the FAQ by Friday."
		expect(draftWriting({ action: "improve", prompt: "", text, page: text, title: "Launch" })).toMatch(/^Because the launch slipped/u)
		expect(fromMarkdown(draftWriting({ action: "actions", prompt: "", text, page: text, title: "Launch" })).map((b) => b.type)).toEqual(["todo", "todo"])
		expect(fromMarkdown(draftWriting({ action: "list:numbered", prompt: "", text, page: text, title: "Launch" })).map((b) => b.type)).toEqual(["numbered", "numbered"])
		expect(fromMarkdown(draftWriting({ action: "table", prompt: "", text, page: text, title: "Launch" }))[0]?.type).toBe("table")
		expect(draftWriting({ action: null, prompt: "make it shorter", text, page: text, title: "Launch" })).toBe("Because the launch slipped, we will need to tell sales.")
	})
})
