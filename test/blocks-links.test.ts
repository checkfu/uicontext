import { describe, expect, it } from "vitest"
import { type Block, fromMarkdown, inlineShortcut, toMarkdown } from "../src/Blocks.ts"

// Web addresses in Markdown: one that holds parentheses keeps the ")" that closes one, and one
// standing on its own, in `<…>` or bare, is a link.

const VENUS = "https://en.wikipedia.org/wiki/Venus_(planet)"
const read = (source: string) => fromMarkdown(source, () => "b1").flatMap((block) => block.content.map((inline) => [inline.text, inline.href]))
const typed = (text: string) => {
	const blocks: ReadonlyArray<Block> = [{ id: "b1", type: "paragraph", content: [{ text }] }]
	return inlineShortcut(blocks, { block: "b1", offset: text.length })?.blocks[0]?.content.map((inline) => [inline.text, inline.href])
}

describe("an address that holds parentheses", () => {
	it("is whole in a link, with nothing stray after it, and is written back the same", () => {
		const source = `[Venus](${VENUS}) here.`
		expect(read(source)).toEqual([["Venus", VENUS], [" here.", undefined]])
		expect(toMarkdown(fromMarkdown(source))).toBe(source)
	})

	it("is whole in a picture, and in a link as it is typed", () => {
		expect(fromMarkdown("![chart](https://example.com/img_(1).png)")[0]).toMatchObject({ type: "image", image: { src: "https://example.com/img_(1).png" } })
		expect(typed(`[Venus](${VENUS})`)).toEqual([["Venus", VENUS]])
	})
})

describe("an address on its own", () => {
	it("is a link, without what the sentence puts after it", () => {
		expect(read(`See https://example.com/a. Also (${VENUS}), <https://example.net> and www.example.io today.`)).toEqual([
			["See ", undefined],
			["https://example.com/a", "https://example.com/a"],
			[". Also (", undefined],
			[VENUS, VENUS],
			["), ", undefined],
			["https://example.net", "https://example.net"],
			[" and ", undefined],
			["www.example.io", "https://www.example.io"],
			[" today.", undefined],
		])
	})

	it("keeps its underscores, and is no link inside a word, a link's words or code", () => {
		expect(read("[see https://a.example/x](https://b.example/y) and https://c.example/a_b_c")).toEqual([
			["see https://a.example/x", "https://b.example/y"],
			[" and ", undefined],
			["https://c.example/a_b_c", "https://c.example/a_b_c"],
		])
		expect(read("xhttps://a.example")).toEqual([["xhttps://a.example", undefined]])
		expect(read("`https://a.example`")).toEqual([["https://a.example", undefined]])
	})

	it("keeps the marks around it, and reads back the same once written", () => {
		expect(fromMarkdown("**https://a.example/x**")[0]?.content).toEqual([{ text: "https://a.example/x", href: "https://a.example/x", marks: ["bold"] }])
		const once = toMarkdown(fromMarkdown("Go to https://example.com/p now"))
		expect(toMarkdown(fromMarkdown(once))).toBe(once)
	})

	it("keeps the characters Markdown escapes, however often it's written and read", () => {
		for (const address of ["https://c.example/a_b_c", VENUS, "https://x.example/a*b?c=[1]", "https://x.example/~me#a|b"]) {
			for (const href of [undefined, address]) {
				let blocks: ReadonlyArray<Block> = [{ id: "b1", type: "paragraph", content: [{ text: "see " }, href === undefined ? { text: address } : { text: address, href }] }]
				for (let saved = 0; saved < 3; saved++) blocks = fromMarkdown(toMarkdown(blocks), () => "b1")
				expect(blocks[0]?.content).toEqual([{ text: "see " }, { text: address, href: address }])
			}
		}
	})

	it("is written so it can be read back when a parenthesis in it is never closed", () => {
		const blocks: ReadonlyArray<Block> = [{ id: "b1", type: "paragraph", content: [{ text: "map", href: "https://a.example/x(y" }] }]
		expect(read(toMarkdown(blocks))).toEqual([["map", "https://a.example/x%28y"]])
		expect(read("https://a.example/x(")).toEqual([["https://a.example/x", "https://a.example/x"], ["(", undefined]])
	})

	it("keeps parentheses inside parentheses", () => {
		expect(read("[x](https://a.example/(a(b)))")).toEqual([["x", "https://a.example/(a(b))"]])
	})

	it("becomes a link when a space is typed after it", () => {
		expect(typed("see https://a.example/x, ")).toEqual([["see ", undefined], ["https://a.example/x", "https://a.example/x"], [", ", undefined]])
		expect(typed("plain words ")).toBeUndefined()
	})
})
