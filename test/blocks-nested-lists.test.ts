import { describe, expect, it } from "vitest"
import { type Block, fromMarkdown, toMarkdown } from "../src/Blocks.ts"

// A list inside a list, as CommonMark has it: a child starts under its parent's words, so how far in
// depends on how wide the parent's marker is.

const shape = (blocks: ReadonlyArray<Block>) => blocks.map((block) => [block.type, block.indent ?? 0, block.content[0]?.text])

describe("a list inside a list, as Markdown", () => {
	it("is written under the words of its parent's marker, whatever the marker's width", () => {
		const source = ["1. first", "   1. nested", "   - bullet under number", "- bullet", "  1. number under bullet", "     - deeper"].join("\n")
		const blocks = fromMarkdown(source)
		expect(shape(blocks)).toEqual([
			["numbered", 0, "first"],
			["numbered", 1, "nested"],
			["bulleted", 1, "bullet under number"],
			["bulleted", 0, "bullet"],
			["numbered", 1, "number under bullet"],
			["bulleted", 2, "deeper"],
		])
		expect(toMarkdown(blocks)).toBe(source)
	})

	it("is four spaces under a tenth item, and reads back as the same blocks", () => {
		const source = [...Array.from({ length: 10 }, (_, at) => `${at + 1}. item ${at + 1}`), "    - under ten"].join("\n")
		const blocks = fromMarkdown(source)
		expect(blocks.at(-1)?.indent).toBe(1)
		expect(toMarkdown(blocks)).toBe(source)
	})

	it("reads four spaces or a tab a level, and the two spaces under a number older documents hold", () => {
		expect(shape(fromMarkdown("- a\n    - b\n        - c")).map(([, indent]) => indent)).toEqual([0, 1, 2])
		expect(shape(fromMarkdown("- a\n\t- b\n\t\t- c")).map(([, indent]) => indent)).toEqual([0, 1, 2])
		expect(shape(fromMarkdown("1. first\n  1. nested")).map(([, indent]) => indent)).toEqual([0, 1])
	})

	it("keeps a line break in its item, and the levels under it", () => {
		const blocks = fromMarkdown([...Array.from({ length: 9 }, (_, at) => `${at + 1}. item`), "10. a\\", "- not an item", "    - under ten"].join("\n"))
		expect(shape(blocks).slice(9)).toEqual([["numbered", 0, "a\n- not an item"], ["bulleted", 1, "under ten"]])
		expect(shape(fromMarkdown(toMarkdown(blocks)))).toEqual(shape(blocks))
	})

	it("starts over after a code block", () => {
		const blocks: ReadonlyArray<Block> = [
			{ id: "a", type: "bulleted", content: [{ text: "a" }] },
			{ id: "b", type: "code", content: [{ text: "x" }] },
			{ id: "c", type: "bulleted", indent: 2, content: [{ text: "c" }] },
		]
		expect(shape(fromMarkdown(toMarkdown(blocks))).map(([, indent]) => indent)).toEqual([0, 0, 2])
	})

	// Markdown has no way to say "two levels in" under an item: what's written settles at one
	it("brings an item that skips a level to the one below its parent, and it stays there", () => {
		const blocks: ReadonlyArray<Block> = [
			{ id: "a", type: "bulleted", content: [{ text: "a" }] },
			{ id: "c", type: "bulleted", indent: 2, content: [{ text: "c" }] },
		]
		const once = fromMarkdown(toMarkdown(blocks))
		expect(shape(once).map(([, indent]) => indent)).toEqual([0, 1])
		expect(shape(fromMarkdown(toMarkdown(once)))).toEqual(shape(once))
	})

	it("keeps an item's level with no item above it", () => {
		const blocks: ReadonlyArray<Block> = [{ id: "a", type: "bulleted", indent: 2, content: [{ text: "deep" }] }]
		expect(shape(fromMarkdown(toMarkdown(blocks)))).toEqual([["bulleted", 2, "deep"]])
	})
})
