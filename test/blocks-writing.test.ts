import { describe, expect, it } from "vitest"
import { textDirection } from "../src/EditorBlocks.ts"
import {
	backspaceAtStart,
	type Block,
	deleteAtEnd,
	fromHtml,
	fromMarkdown,
	type HtmlNodeLike,
	imageSrc,
	insertImage,
	linkAt,
	pressEnter,
	replaceRange,
	setType,
	toMarkdown,
	updateBlock,
} from "../src/Blocks.ts"
import { BlocksView } from "../src/EditorBlocks.ts"
import { serverHtml } from "./kitHarness.ts"

// Writing a long document: the edges found by typing, pasting and linking in a real browser.

const ids = () => {
	let n = 0
	return () => `n${(n += 1)}`
}
const p = (id: string, text: string, extra: Partial<Block> = {}): Block => ({ id, type: "paragraph", content: text === "" ? [] : [{ text }], ...extra })
const at = (block: string, offset: number) => ({ anchor: { block, offset }, focus: { block, offset } })
const texts = (blocks: ReadonlyArray<Block>) => blocks.map((b) => `${b.type}:${b.content.map((i) => i.text).join("")}`)
const el = (name: string, kids: ReadonlyArray<HtmlNodeLike>, attrs: Record<string, string> = {}): HtmlNodeLike => ({
	nodeType: 1,
	nodeName: name,
	textContent: kids.map((k) => k.textContent).join(""),
	childNodes: kids,
	getAttribute: (n) => attrs[n] ?? null,
})
const t = (text: string): HtmlNodeLike => ({ nodeType: 3, nodeName: "#text", textContent: text, childNodes: [] })
const picture: Block = { id: "img", type: "image", content: [{ text: "Signups by week" }], image: { src: "https://cdn.example.com/chart.png" } }

describe("links", () => {
	const doc: ReadonlyArray<Block> = [
		{ id: "a", type: "paragraph", content: [{ text: "See " }, { text: "the ", href: "https://example.com" }, { text: "spec", marks: ["bold"], href: "https://example.com" }, { text: " now" }] },
	]
	it("finds the whole link the caret is in, across runs with different marks, edges included", () => {
		expect(linkAt(doc, { block: "a", offset: 6 })).toEqual({ href: "https://example.com", range: { anchor: { block: "a", offset: 4 }, focus: { block: "a", offset: 12 } } })
		expect(linkAt(doc, { block: "a", offset: 4 })?.href).toBe("https://example.com")
		expect(linkAt(doc, { block: "a", offset: 12 })?.href).toBe("https://example.com")
		expect(linkAt(doc, { block: "a", offset: 2 })).toBeUndefined()
		expect(linkAt(doc, { block: "a", offset: 14 })).toBeUndefined()
	})
})

describe("code blocks", () => {
	it("leave the code on Enter after two empty lines at the end, keeping the code's text", () => {
		const code: Block = { id: "c", type: "code", language: "ts", content: [{ text: "let a = 1\n\n" }] }
		const out = pressEnter([code], at("c", 11), ids())
		expect(texts(out.blocks)).toEqual(["code:let a = 1", "paragraph:"])
		expect(out.blocks[0]!.language).toBe("ts")
		expect(out.caret).toEqual({ block: "n1", offset: 0 })
		// one empty line is still a new line inside the code
		const inside = pressEnter([{ ...code, content: [{ text: "let a = 1\n" }] }], at("c", 10), ids())
		expect(texts(inside.blocks)).toEqual(["code:let a = 1\n\n"])
	})

	it("change language, and lose it again with undefined", () => {
		const code: Block = { id: "c", type: "code", content: [{ text: "x" }] }
		const typed = updateBlock([code], "c", { language: "python" })
		expect(typed[0]!.language).toBe("python")
		expect("language" in updateBlock(typed, "c", { language: undefined })[0]!).toBe(false)
	})
})

describe("pasting", () => {
	it("onto an empty heading keeps the pasted blocks' own types", () => {
		const doc: ReadonlyArray<Block> = [{ id: "h", type: "heading1", content: [] }]
		const pasted = fromMarkdown("first line\n\n- a list item\n\nlast line", ids())
		const out = replaceRange(doc, at("h", 0), pasted, ids())
		expect(texts(out.blocks)).toEqual(["paragraph:first line", "bulleted:a list item", "paragraph:last line"])
		expect(out.blocks[0]!.id).toBe("h")
	})

	it("ignores the bold wrapper some apps put around everything they copy", () => {
		const html = el("BODY", [
			el("B", [el("H1", [t("Launch plan")]), el("P", [el("SPAN", [t("Owner:")], { style: "font-weight:700" }), t(" Maya")])], { style: "font-weight:normal" }),
		])
		const blocks = fromHtml(html, ids())
		expect(texts(blocks)).toEqual(["heading1:Launch plan", "paragraph:Owner: Maya"])
		expect(blocks[0]!.content).toEqual([{ text: "Launch plan" }])
		expect(blocks[1]!.content).toEqual([{ text: "Owner:", marks: ["bold"] }, { text: " Maya" }])
	})

	it("keeps pictures with safe addresses and drops the rest", () => {
		const html = el("BODY", [
			el("P", [t("Before")]),
			el("IMG", [], { src: "https://cdn.example.com/a.png", alt: "Dashboard", width: "800", height: "600" }),
			el("IMG", [], { src: "javascript:alert(1)", alt: "nope" }),
			el("P", [t("After")]),
		])
		const blocks = fromHtml(html, ids())
		expect(texts(blocks)).toEqual(["paragraph:Before", "image:", "paragraph:nope", "paragraph:After"])
		expect(blocks[1]!.image).toEqual({ src: "https://cdn.example.com/a.png", alt: "Dashboard", width: 800, height: 600 })
		expect(imageSrc("data:image/png;base64,AAAA")).toBeDefined()
		expect(imageSrc("data:text/html;base64,AAAA")).toBeUndefined()
		expect(imageSrc("javascript:alert(1)")).toBeUndefined()
	})
})

describe("image blocks", () => {
	it("round-trip through Markdown with their caption", () => {
		const md = toMarkdown([picture])
		expect(md).toBe("![Signups by week](https://cdn.example.com/chart.png)")
		expect(fromMarkdown(md, ids())[0]).toMatchObject({ type: "image", image: { src: "https://cdn.example.com/chart.png" }, content: [{ text: "Signups by week" }] })
	})

	it("Enter in a caption starts a line of text below", () => {
		const out = pressEnter([picture], at("img", 15), ids())
		expect(texts(out.blocks)).toEqual(["image:Signups by week", "paragraph:"])
		expect(out.blocks[0]!.image).toBeDefined()
	})

	it("Backspace keeps the picture: a caption with text stays, an empty caption takes the picture away", () => {
		expect(backspaceAtStart([picture], "img").blocks).toEqual([picture])
		const empty = { ...picture, content: [] }
		expect(texts(backspaceAtStart([empty], "img").blocks)).toEqual(["paragraph:"])
	})

	it("text below doesn't join the caption; an empty line goes and the caret moves up", () => {
		const below = backspaceAtStart([picture, p("b", "next")], "b")
		expect(texts(below.blocks)).toEqual(["image:Signups by week", "paragraph:next"])
		expect(below.caret).toEqual({ block: "img", offset: 15 })
		expect(texts(backspaceAtStart([picture, p("b", "")], "b").blocks)).toEqual(["image:Signups by week"])
		expect(texts(deleteAtEnd([p("a", "x"), picture], "a").blocks)).toEqual(["paragraph:x", "image:Signups by week"])
	})

	it("can't be turned into text, and an image block fills an empty line", () => {
		expect(setType([picture], "img", "heading1")).toEqual([picture])
		const out = insertImage([p("a", "")], "a", undefined, ids())
		expect(texts(out.blocks)).toEqual(["image:"])
		expect(out.caret.block).toBe("n1")
	})
})

describe("read-only toggles", () => {
	it("draw as disclosures with their nested blocks inside, open unless collapsed", async () => {
		const blocks: ReadonlyArray<Block> = [
			{ id: "t", type: "toggle", content: [{ text: "Who to call" }], collapsed: true },
			p("c", "The platform lead", { indent: 1 }),
			p("d", "After"),
		]
		const html = await serverHtml((h) => BlocksView(h, { blocks }))
		expect(html).toMatch(/<details(?![^>]*open)[^>]*><summary[^>]*data-block="t"/)
		expect(html.indexOf("The platform lead")).toBeLessThan(html.indexOf("</details>"))
		expect(html.indexOf("After")).toBeGreaterThan(html.indexOf("</details>"))
	})
})


describe("reading direction", () => {
	it("follows a block's first letter, and the page when it has none", () => {
		expect(textDirection("We deploy from main.")).toBe("ltr")
		expect(textDirection("نشر من الفرع الرئيسي")).toBe("rtl")
		expect(textDirection("12. שלום")).toBe("rtl")
		expect(textDirection("١٢٣ ")).toBeUndefined()
		expect(textDirection("")).toBeUndefined()
	})
})
