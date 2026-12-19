import { describe, expect, it } from "vitest"
import {
	blockShortcut,
	type Block,
	type BlockType,
	contentLength,
	endingInWords,
	fromMarkdown,
	inCell,
	inlineShortcut,
	paragraph,
	toMarkdown,
} from "../src/Blocks.ts"

// Typed Markdown, and what a triple-click picks: a link written as `[words](address)` becomes one
// once its bracket closes; a line's prefix makes only a block type the editor holds; a pipe in a
// table cell's code stays in its cell; a line picked with a triple-click ends in its own words.

const p = (id: string, text: string, extra: Partial<Block> = {}): Block => ({ id, type: "paragraph", content: text === "" ? [] : [{ text }], ...extra })
/** A place in `block`, `offset` characters in: a caret, or an end of a range. */
const point = (block: string, offset: number) => ({ block, offset })
const ids = () => {
	let n = 0
	return () => `n${++n}`
}
/** The caret after all of `block`. */
const endOf = (block: Block) => point(block.id, contentLength(block.content))

describe("a link typed as Markdown", () => {
	it("becomes the words, linked, once its bracket closes", () => {
		const text = "See [the docs](https://example.com/spec) now"
		const edit = inlineShortcut([p("a", text)], point("a", text.indexOf(")") + 1))
		expect(edit?.blocks[0]?.content).toEqual([{ text: "See " }, { text: "the docs", href: "https://example.com/spec" }, { text: " now" }])
		// the caret lands after the words, and what was typed after the bracket stays
		expect(edit?.caret).toEqual({ block: "a", offset: "See the docs".length })
		expect(toMarkdown(edit!.blocks)).toBe("See [the docs](https://example.com/spec) now")
	})

	it("keeps the words' marks, and links a bare domain over https", () => {
		const block: Block = { id: "a", type: "paragraph", content: [{ text: "See [" }, { text: "the docs", marks: ["bold"] }, { text: "](example.com)" }] }
		const edit = inlineShortcut([block], endOf(block))
		expect(edit?.blocks[0]?.content).toEqual([{ text: "See " }, { text: "the docs", marks: ["bold"], href: "https://example.com" }])
		expect(edit?.caret).toEqual({ block: "a", offset: 12 })
	})

	it("stays as typed for an address a page may not follow, a picture, or brackets that don't pair", () => {
		for (const text of ["[x](javascript:alert(1))", "![alt](https://example.com/a.png)", "[a](b (c))", "[a [b] c](/d)", "[a](/b/c", "a](/b)", "[](/b)"]) {
			expect(inlineShortcut([p("a", text)], point("a", text.length)), text).toBeNull()
		}
	})

	it("stays as typed when a mention sits in the bracket's words", () => {
		const block: Block = {
			id: "a",
			type: "paragraph",
			content: [{ text: "[" }, { text: "Ana Ruiz", mention: { kind: "person", id: "u1", label: "Ana Ruiz" } }, { text: "](/people/ana)" }],
		}
		expect(inlineShortcut([block], endOf(block))).toBeNull()
	})
})

describe("a line's Markdown prefix", () => {
	const types = (...allowed: ReadonlyArray<BlockType>) => new Set(allowed)

	it("makes `>` a toggle where the editor holds them, and a quote where it doesn't, as Markdown reads it", () => {
		const line = [p("a", "> Plan")]
		expect(blockShortcut(line, point("a", 2))?.blocks[0]).toMatchObject({ type: "toggle", content: [{ text: "Plan" }] })
		expect(blockShortcut(line, point("a", 2), undefined, types("paragraph", "toggle", "quote"))?.blocks[0]).toMatchObject({ type: "toggle" })
		expect(blockShortcut(line, point("a", 2), undefined, types("paragraph", "quote"))?.blocks[0]).toMatchObject({ type: "quote", content: [{ text: "Plan" }] })
		// an editor that holds neither keeps the text as typed
		expect(blockShortcut(line, point("a", 2), undefined, types("paragraph"))).toBeNull()
	})

	it("makes only a block the editor holds, whatever the prefix", () => {
		const plain = types("paragraph", "bulleted")
		expect(blockShortcut([p("a", "# Title")], point("a", 2), undefined, plain)).toBeNull()
		expect(blockShortcut([p("a", "[] ")], point("a", 3), undefined, plain)).toBeNull()
		expect(blockShortcut([p("a", '" Said')], point("a", 2), undefined, plain)).toBeNull()
		expect(blockShortcut([p("a", "- item")], point("a", 2), undefined, plain)?.blocks[0]).toMatchObject({ type: "bulleted", content: [{ text: "item" }] })
		// a code block and a rule answer the same rule
		expect(blockShortcut([p("a", "```")], point("a", 3), undefined, plain)).toBeNull()
		expect(blockShortcut([p("a", "---")], point("a", 3), ids(), plain)).toBeNull()
		expect(blockShortcut([p("a", "```")], point("a", 3))?.blocks[0]).toMatchObject({ type: "code" })
		expect(blockShortcut([p("a", "---")], point("a", 3), ids())?.blocks[0]).toMatchObject({ type: "divider" })
	})

	it("turns a list item into another block only when the editor holds it", () => {
		const item = p("a", "# Title", { type: "bulleted" })
		expect(blockShortcut([item], point("a", 2), undefined, types("bulleted", "heading1"))?.blocks[0]).toMatchObject({ type: "heading1" })
		expect(blockShortcut([item], point("a", 2), undefined, types("bulleted", "quote"))).toBeNull()
	})
})

describe("a pipe in a table cell", () => {
	const table: Block = {
		id: "t",
		type: "table",
		content: [],
		table: {
			header: true,
			rows: [[[{ text: "a|b", marks: ["code"] }], [{ text: "x | y" }], [{ text: "a`|`b", marks: ["code"] }]]],
		},
	}

	it("inside a code span doesn't end the cell: the table reads back with its three cells", () => {
		const md = toMarkdown([table])
		expect(md).toContain("| `a\\|b` | x \\| y | ``a`\\|`b`` |")
		expect(fromMarkdown(md, ids())[0]).toMatchObject({ type: "table", table: table.table })
	})

	it("is escaped once in a cell's Markdown, never twice", () => {
		expect(inCell("`a|b`")).toBe("`a\\|b`")
		expect(inCell("x \\| y")).toBe("x \\| y")
		// two backslashes before a pipe hide no escape: one more keeps them through the reader
		expect(inCell("a\\\\|b")).toBe("a\\\\\\|b")
		expect(inCell("|")).toBe("\\|")
		expect(inCell("no pipe")).toBe("no pipe")
	})
})

describe("a line picked with a triple-click", () => {
	const page: ReadonlyArray<Block> = [p("a", "Alpha"), { id: "r", type: "divider", content: [] }, p("b", "Bravo"), p("c", "Charlie")]

	it("ends in its own words, not at the start of the line after", () => {
		expect(endingInWords(page, { anchor: point("a", 0), focus: point("b", 0) })).toEqual({ anchor: point("a", 0), focus: point("a", 5) })
		// picked backwards, the anchor is the end that moves
		expect(endingInWords(page, { anchor: point("b", 0), focus: point("a", 0) })).toEqual({ anchor: point("a", 5), focus: point("a", 0) })
		// the last line of words before the one it reaches: a rule in between is no line of words
		expect(endingInWords(page, { anchor: point("c", 0), focus: point("a", 0) })).toEqual({ anchor: point("b", 5), focus: point("a", 0) })
	})

	it("is any other range as it is", () => {
		const intoWords = { anchor: point("a", 0), focus: point("c", 2) }
		const within = { anchor: point("a", 2), focus: point("a", 4) }
		const empty = paragraph("e")
		expect(endingInWords(page, intoWords)).toBe(intoWords)
		expect(endingInWords(page, within)).toBe(within)
		// an empty line after is reached at its only place, and the words before it are where it ends
		expect(endingInWords([p("a", "Alpha"), empty], { anchor: point("a", 0), focus: point("e", 0) })).toEqual({ anchor: point("a", 0), focus: point("a", 5) })
	})
})
