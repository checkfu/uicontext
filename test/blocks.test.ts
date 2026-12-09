import { describe, expect, it } from "vitest"
import { parseInline, backspaceAtStart, editInlineMath, isMath, toInlineMath, type Block, dropBeside, blockShortcut, columnRuns, deleteAtEnd, deleteRange, fromHtml, fromMarkdown, fromText, headingsOf, dropDepths, hiddenBlocks, type HtmlNodeLike, indentBlocks, inlineShortcut, insertColumns, insertMention, linkMentions, mentionRef, moveBlocksTo, numbering, toggleMark, toMarkdown, rangeHasMark, replaceRange, pressEnter, revision, safeHref, setLink, setType, settleColumns, unstackColumns, textIn, toHtml } from "../src/Blocks.ts"

const ids = () => {
	let n = 0
	return () => {
		n += 1
		return `n${n}`
	}
}
const p = (id: string, text: string, extra: Partial<Block> = {}): Block => ({
	id,
	type: "paragraph",
	content: text === "" ? [] : [{ text }],
	...extra,
})
const h2 = (id: string, text: string): Block => ({ ...p(id, text), type: "heading2" })
const at = (block: string, offset: number) => ({ anchor: { block, offset }, focus: { block, offset } })
const texts = (blocks: ReadonlyArray<Block>) => blocks.map((b) => `${b.type}:${b.content.map((i) => i.text).join("")}`)

describe("K-EDITOR's block model", () => {
	it("splits a line on Enter; lists continue, an empty item steps out, code takes a new line", () => {
		const doc = [p("a", "Hello world")]
		const split = pressEnter(doc, at("a", 5), ids())
		expect(texts(split.blocks)).toEqual(["paragraph:Hello", "paragraph: world"])
		expect(split.caret).toEqual({ block: "n1", offset: 0 })

		const list = [p("a", "one", { type: "bulleted" })]
		const next = pressEnter(list, at("a", 3), ids())
		expect(texts(next.blocks)).toEqual(["bulleted:one", "bulleted:"])
		const out = pressEnter(next.blocks, at("n1", 0), ids())
		expect(texts(out.blocks)).toEqual(["bulleted:one", "paragraph:"])

		const nested = [p("a", "", { type: "todo", indent: 1, checked: true })]
		expect(pressEnter(nested, at("a", 0), ids()).blocks[0]).toMatchObject({ type: "todo", indent: 0 })
		// an empty line inside a toggle steps out of it
		const inToggle = [p("t", "Fold", { type: "toggle" }), p("a", "", { indent: 1 })]
		expect(pressEnter(inToggle, at("a", 0), ids()).blocks[1]).toMatchObject({ id: "a", type: "paragraph", indent: 0 })

		const code = [p("c", "let x", { type: "code" })]
		expect(texts(pressEnter(code, at("c", 5), ids()).blocks)).toEqual(["code:let x\n"])

		const heading = [p("h", "Title", { type: "heading1" })]
		expect(texts(pressEnter(heading, at("h", 5), ids()).blocks)).toEqual(["heading1:Title", "paragraph:"])
		// Enter at the start of a line opens one above and keeps the caret with the text
		const above = pressEnter(heading, at("h", 0), ids())
		expect(texts(above.blocks)).toEqual(["paragraph:", "heading1:Title"])
		expect(above.caret).toEqual({ block: "h", offset: 0 })
	})

	it("Backspace at the start: a styled block becomes text, nested steps out, text joins the line above", () => {
		const doc = [p("a", "First"), p("b", "Second", { type: "heading2" })]
		const plain = backspaceAtStart(doc, "b")
		expect(texts(plain.blocks)).toEqual(["paragraph:First", "paragraph:Second"])
		const joined = backspaceAtStart(plain.blocks, "b")
		expect(texts(joined.blocks)).toEqual(["paragraph:FirstSecond"])
		expect(joined.caret).toEqual({ block: "a", offset: 5 })
		expect(backspaceAtStart([p("a", "x", { indent: 2 })], "a").blocks[0]!.indent).toBe(1)
		const divider: Block = { id: "d", type: "divider", content: [] }
		expect(texts(backspaceAtStart([divider, p("b", "after")], "b").blocks)).toEqual(["paragraph:after"])
		expect(texts(deleteAtEnd([p("a", "one"), p("b", "two")], "a").blocks)).toEqual(["paragraph:onetwo"])
	})

	it("deletes across blocks, keeping the first block's type", () => {
		const doc = [p("a", "Alpha", { type: "heading1" }), p("b", "Beta"), p("c", "Gamma")]
		const edit = deleteRange(doc, { anchor: { block: "c", offset: 2 }, focus: { block: "a", offset: 2 } })
		expect(texts(edit.blocks)).toEqual(["heading1:Almma"])
		expect(edit.caret).toEqual({ block: "a", offset: 2 })
		expect(textIn(doc, { anchor: { block: "a", offset: 3 }, focus: { block: "b", offset: 2 } })).toBe("ha\nBe")
	})

	it("toggles marks over a range and links only safe URLs", () => {
		const doc = [p("a", "make this bold")]
		const range = { anchor: { block: "a", offset: 5 }, focus: { block: "a", offset: 9 } }
		const bold = toggleMark(doc, range, "bold")
		expect(bold[0]!.content).toEqual([{ text: "make " }, { text: "this", marks: ["bold"] }, { text: " bold" }])
		expect(rangeHasMark(bold, range, "bold")).toBe(true)
		expect(toggleMark(bold, range, "bold")[0]!.content).toEqual([{ text: "make this bold" }])
		expect(setLink(doc, range, "javascript:alert(1)")[0]!.content).toEqual([{ text: "make this bold" }])
		expect(setLink(doc, range, "example.com")[0]!.content[1]).toEqual({ text: "this", href: "https://example.com" })
		expect(safeHref("mailto:a@b.co")).toBe("mailto:a@b.co")
		expect(safeHref("data:text/html,x")).toBeUndefined()
	})

	it("turns Markdown typed at the start of a line into blocks, and inline Markdown into marks", () => {
		expect(blockShortcut([p("a", "# Title")], { block: "a", offset: 2 })?.blocks[0]).toMatchObject({
			type: "heading1",
			content: [{ text: "Title" }],
		})
		expect(blockShortcut([p("a", "[] ")], { block: "a", offset: 3 })?.blocks[0]).toMatchObject({
			type: "todo",
			checked: false,
		})
		expect(blockShortcut([p("a", "1. ")], { block: "a", offset: 3 })?.blocks[0]?.type).toBe("numbered")
		const divider = blockShortcut([p("a", "---")], { block: "a", offset: 3 }, ids())
		expect(texts(divider!.blocks)).toEqual(["divider:", "paragraph:"])
		expect(blockShortcut([p("a", "```")], { block: "a", offset: 3 })?.blocks[0]?.type).toBe("code")
		expect(blockShortcut([p("a", "> ")], { block: "a", offset: 2 })?.blocks[0]?.type).toBe("toggle")
		expect(blockShortcut([p("a", '" ')], { block: "a", offset: 2 })?.blocks[0]?.type).toBe("quote")
		expect(blockShortcut([p("a", "no shortcut")], { block: "a", offset: 3 })).toBeNull()
		// a heading doesn't turn into a list by typing in it
		expect(blockShortcut([p("a", "- x", { type: "heading1" })], { block: "a", offset: 2 })).toBeNull()

		const bold = inlineShortcut([p("a", "a **big** deal")], { block: "a", offset: 9 })
		expect(bold?.blocks[0]!.content).toEqual([{ text: "a " }, { text: "big", marks: ["bold"] }, { text: " deal" }])
		expect(bold?.caret).toEqual({ block: "a", offset: 5 })
		expect(inlineShortcut([p("a", "use `npm`")], { block: "a", offset: 9 })?.blocks[0]!.content[1]).toEqual({
			text: "npm",
			marks: ["code"],
		})
		expect(inlineShortcut([p("a", "an *aside*")], { block: "a", offset: 10 })?.blocks[0]!.content[1]).toEqual({
			text: "aside",
			marks: ["italic"],
		})
		expect(inlineShortcut([p("a", "snake_case_name")], { block: "a", offset: 15 })).toBeNull()
		expect(inlineShortcut([p("a", "** x**")], { block: "a", offset: 6 })).toBeNull()
	})

	it("nests with Tab one level under the block above at most", () => {
		const doc = [p("a", "one", { type: "bulleted" }), p("b", "two", { type: "bulleted" })]
		const once = indentBlocks(doc, ["b"], 1)
		expect(once[1]!.indent).toBe(1)
		expect(indentBlocks(once, ["b"], 1)[1]!.indent).toBe(1)
		expect(indentBlocks(doc, ["a"], 1)[0]!.indent).toBeUndefined()
		expect(indentBlocks(once, ["b"], -1)[1]!.indent).toBeUndefined()
	})

	it("numbers lists per depth and hides a collapsed toggle's children", () => {
		const doc = [
			p("1", "a", { type: "numbered" }),
			p("2", "b", { type: "numbered" }),
			p("2a", "b1", { type: "numbered", indent: 1 }),
			p("3", "c", { type: "numbered" }),
			p("x", "text"),
			p("4", "again", { type: "numbered" }),
		]
		expect([...numbering(doc)]).toEqual([
			["1", 1],
			["2", 2],
			["2a", 1],
			["3", 3],
			["4", 1],
		])
		const toggle = [p("t", "More", { type: "toggle", collapsed: true }), p("c", "inside", { indent: 1 }), p("o", "out")]
		expect([...hiddenBlocks(toggle)]).toEqual(["c"])
	})

	it("folds a heading as a toggle: hides what's under it, takes its first child, and keeps folding as another size", () => {
		const doc = [p("h", "Launch", { type: "heading2", toggle: true, collapsed: true }), p("c", "inside", { indent: 1 }), p("o", "out")]
		expect([...hiddenBlocks(doc)]).toEqual(["c"])
		expect([...hiddenBlocks([{ ...doc[0]!, toggle: undefined }, ...doc.slice(1)])]).toEqual([])
		const open = [{ ...doc[0]!, collapsed: false }, ...doc.slice(1)]
		const entered = pressEnter(open, { anchor: { block: "h", offset: 6 }, focus: { block: "h", offset: 6 } }, () => "n")
		expect(entered.blocks[1]).toMatchObject({ id: "n", type: "paragraph", indent: 1 })
		expect(setType(doc, "h", "heading1")[0]).toMatchObject({ type: "heading1", toggle: true, collapsed: true })
		expect(setType(doc, "h", "paragraph")[0]).not.toHaveProperty("toggle")
		expect(setType([p("x", "Plan")], "x", "heading3", { toggle: true })[0]).toMatchObject({ type: "heading3", toggle: true })
		expect(dropDepths([doc[0]!, p("o", "out")], ["o"], null).max).toBe(1)
	})

	it("inserts a mention as one character, and replaces a range with blocks", () => {
		const doc = [p("a", "ask @an")]
		const edit = insertMention(
			doc,
			{ anchor: { block: "a", offset: 4 }, focus: { block: "a", offset: 7 } },
			{
				kind: "person",
				id: "u1",
				label: "Ana",
			},
		)
		expect(edit.blocks[0]!.content).toEqual([
			{ text: "ask " },
			{ text: "Ana", mention: { kind: "person", id: "u1", label: "Ana" } },
			{ text: " " },
		])
		expect(edit.caret.offset).toBe(6)

		const rewritten = replaceRange(
			[p("a", "Keep this, fix that.")],
			{ anchor: { block: "a", offset: 11 }, focus: { block: "a", offset: 19 } },
			[p("r", "change it")],
		)
		expect(texts(rewritten.blocks)).toEqual(["paragraph:Keep this, change it."])
		const multi = replaceRange([p("a", "before after")], at("a", 7), [p("x", "one"), p("y", "two")], ids())
		// pasted paragraphs join the line at the caret, as every editor does
		expect(texts(multi.blocks)).toEqual(["paragraph:before one", "paragraph:twoafter"])
		const headed = replaceRange([p("a", "before after")], at("a", 7), [h2("x", "Title"), p("y", "two")], ids())
		expect(texts(headed.blocks)).toEqual(["paragraph:before ", "heading2:Title", "paragraph:twoafter"])
	})

	it("replaceRange keeps an AI rewrite or a paste exact: no stray empty line, and the first block keeps its id", () => {
		const span = (a: string, ao: number, f: string, fo: number) => ({
			anchor: { block: a, offset: ao },
			focus: { block: f, offset: fo },
		})
		// an AI keep over two whole paragraphs, with two paragraphs back
		const two = [p("a", "First line."), p("b", "Second line."), p("c", "After.")]
		const kept = replaceRange(two, span("a", 0, "b", 12), [p("x", "One."), p("y", "Two.")], ids())
		expect(texts(kept.blocks)).toEqual(["paragraph:One.", "paragraph:Two.", "paragraph:After."])
		expect(kept.blocks[0]!.id).toBe("a")
		expect(kept.caret).toEqual({ block: kept.blocks[1]!.id, offset: 4 })
		// a whole paragraph replaced by a heading and a paragraph: nothing empty is left before them
		const whole = replaceRange([p("a", "Old text"), p("c", "After.")], span("a", 0, "a", 8), [h2("x", "Title"), p("y", "Body")], ids())
		expect(texts(whole.blocks)).toEqual(["heading2:Title", "paragraph:Body", "paragraph:After."])
		// a heading and a paragraph pasted at the start of a line go above it: the line keeps its type, text and id
		const start = replaceRange([h2("a", "Policies")], at("a", 0), [h2("x", "Title"), p("y", "two")], ids())
		expect(texts(start.blocks)).toEqual(["heading2:Title", "paragraph:two", "heading2:Policies"])
		expect(start.blocks[2]!.id).toBe("a")
		expect(start.caret).toEqual({ block: start.blocks[1]!.id, offset: 3 })
		// a pasted table: the caret goes on below it, to the line after or a new one
		const table: Block = { id: "t", type: "table", content: [], table: { rows: [[[{ text: "a" }], [{ text: "b" }]]] } }
		const tabled = replaceRange([p("a", "")], at("a", 0), [table], ids())
		expect(texts(tabled.blocks)).toEqual(["table:", "paragraph:"])
		expect(tabled.caret).toEqual({ block: tabled.blocks[1]!.id, offset: 0 })
		const above = replaceRange([p("a", "Next")], at("a", 0), [table], ids())
		expect(texts(above.blocks)).toEqual(["table:", "paragraph:Next"])
		expect(above.caret).toEqual({ block: "a", offset: 0 })
		// a selection across blocks replaced by one sentence joins them
		const joined = replaceRange(two, span("a", 6, "b", 6), [p("x", "and the")], ids())
		expect(texts(joined.blocks)).toEqual(["paragraph:First and the line.", "paragraph:After."])
		expect(joined.caret).toEqual({ block: "a", offset: 13 })
		// a paste onto an empty line takes the pasted blocks' types
		const empty = replaceRange([p("a", "")], at("a", 0), [h2("x", "Title"), p("y", "Body")], ids())
		expect(texts(empty.blocks)).toEqual(["heading2:Title", "paragraph:Body"])
		// nothing to paste changes nothing but the selection
		expect(texts(replaceRange(two, span("a", 0, "a", 6), [], ids()).blocks)[0]).toBe("paragraph:line.")
	})

	it("writes HTML for other apps, with nested lists, and just the words from one line", () => {
		const doc: ReadonlyArray<Block> = [
			p("h", "Plan", { type: "heading2" }),
			{ ...p("a", ""), content: [{ text: "Ship " }, { text: "now", marks: ["bold"] }, { text: " <ok>", href: "https://example.com" }] },
			p("b", "one", { type: "bulleted" }),
			p("c", "two", { type: "bulleted", indent: 1 }),
			p("d", "done", { type: "todo", checked: true }),
			p("e", "first", { type: "numbered" }),
			p("f", "x < y", { type: "code" }),
		]
		expect(toHtml(doc)).toBe(
			'<h2>Plan</h2><p>Ship <strong>now</strong><a href="https://example.com"> &lt;ok&gt;</a></p><ul><li>one</li><ul><li>two</li></ul><li>☑ done</li></ul><ol><li>first</li></ol><pre><code>x &lt; y</code></pre>',
		)
		expect(toHtml([p("h", "Plan", { type: "heading1" })])).toBe("Plan")
		expect(toHtml([{ ...p("a", ""), content: [{ text: "bad", href: "javascript:alert(1)" }] }])).toBe("bad")
	})

	it("round-trips Markdown", () => {
		const source = [
			"# Plan",
			"",
			"Some **bold**, _italic_, `code`, ~~gone~~ and [a link](https://example.com).",
			"",
			"- one",
			"  - nested",
			"- [x] done",
			"- [ ] todo",
			"1. first",
			"2. second",
			"",
			"> quoted",
			"",
			"```ts",
			"const x = 1",
			"```",
			"",
			"---",
		].join("\n")
		const blocks = fromMarkdown(source, ids())
		expect(texts(blocks)).toEqual([
			"heading1:Plan",
			"paragraph:Some bold, italic, code, gone and a link.",
			"bulleted:one",
			"bulleted:nested",
			"todo:done",
			"todo:todo",
			"numbered:first",
			"numbered:second",
			"quote:quoted",
			"code:const x = 1",
			"divider:",
		])
		expect(blocks[3]!.indent).toBe(1)
		expect(blocks[4]!.checked).toBe(true)
		expect(blocks[9]!.language).toBe("ts")
		expect(toMarkdown(blocks)).toBe(source)
		expect(toMarkdown(fromMarkdown(toMarkdown(blocks), ids()))).toBe(source)
		// what Markdown can't say stays text, and links can't run script
		expect(fromMarkdown("[x](javascript:void) <b>hi</b>", ids())[0]!.content).toEqual([{ text: "x <b>hi</b>" }])
		expect(toMarkdown([p("a", "2 * 3 = 6 # not a heading")])).toBe(String.raw`2 \* 3 = 6 \# not a heading`)
		expect(texts(fromText("plain\nlines", ids()))).toEqual(["paragraph:plain", "paragraph:lines"])
		// an ordered list keeps the number it starts from
		const steps = fromMarkdown("3. Deploy\n4. Watch\n\nThen\n\n1. Rest", ids())
		expect([...numbering(steps).values()]).toEqual([3, 4, 1])
		expect(toMarkdown(steps)).toBe("3. Deploy\n4. Watch\n\nThen\n\n1. Rest")
	})

	it("reads pasted HTML through an allow-list: text, marks, safe links and structure only", () => {
		const el = (name: string, kids: ReadonlyArray<HtmlNodeLike>, attrs: Record<string, string> = {}): HtmlNodeLike => ({
			nodeType: 1,
			nodeName: name,
			textContent: kids.map((k) => k.textContent).join(""),
			childNodes: kids,
			getAttribute: (n) => attrs[n] ?? null,
		})
		const t = (text: string): HtmlNodeLike => ({ nodeType: 3, nodeName: "#text", textContent: text, childNodes: [] })
		const html = el("BODY", [
			el("H2", [t("Heading")]),
			el("SCRIPT", [t("alert(1)")]),
			el(
				"P",
				[
					t("Hello "),
					el("B", [t("bold")]),
					t(" "),
					el("A", [t("evil")], { href: "javascript:x" }),
					t(" "),
					el("A", [t("ok")], { href: "https://ok.dev" }),
				],
				{ onclick: "x" },
			),
			el("UL", [el("LI", [t("item")]), el("LI", [el("INPUT", [], { type: "checkbox", checked: "" }), t("done")])]),
			el("IMG", [], { src: "x", onerror: "alert(1)" }),
			el("PRE", [t("code\nblock\n")]),
			el("HR", []),
			el("P", [el("SPAN", [t("styled")], { style: "font-weight:700" })]),
		])
		const blocks = fromHtml(html, ids())
		expect(texts(blocks)).toEqual([
			"heading2:Heading",
			"paragraph:Hello bold evil ok",
			"bulleted:item",
			"todo:done",
			"code:code\nblock",
			"divider:",
			"paragraph:styled",
		])
		expect(blocks[1]!.content).toEqual([
			{ text: "Hello " },
			{ text: "bold", marks: ["bold"] },
			{ text: " evil " },
			{ text: "ok", href: "https://ok.dev" },
		])
		expect(blocks[3]!.checked).toBe(true)
		expect(blocks[6]!.content).toEqual([{ text: "styled", marks: ["bold"] }])
		expect(JSON.stringify(blocks)).not.toContain("alert")
	})

	it("fingerprints content for agents", () => {
		expect(revision([p("a", "x")])).toBe(revision([p("a", "x")]))
		expect(revision([p("a", "x")])).not.toBe(revision([p("a", "y")]))
	})
})

it("round-trips inline and fenced code containing backticks", () => {
	for (const text of ["`a`", " a ", "  ", "a``b"]) {
		const original = { id: "code", type: "paragraph", content: [{ text, marks: ["code"] }] } as const
		expect(fromMarkdown(toMarkdown([original]))[0]?.content).toEqual(original.content)
	}
	const fenced = { id: "block", type: "code", language: "ts", content: [{ text: "`````\nhello\n`````` text" }] } as const
	expect(fromMarkdown(toMarkdown([fenced]))[0]).toMatchObject({ type: "code", language: "ts", content: fenced.content })
	expect(fromMarkdown("~~~ts\n~~~ code\n~~~~")[0]?.content).toEqual([{ text: "~~~ code" }])
})

it("returns the caret in the generated paragraph after deleting the only divider", () => {
	const result = backspaceAtStart([{ id: "only", type: "divider", content: [] }], "only")
	expect(result.blocks[0]?.type).toBe("paragraph")
	expect(result.caret).toEqual({ block: result.blocks[0]?.id, offset: 0 })
})

describe("a table of contents", () => {
	it("lists the document's headings in order with their level, leaving out empty ones", () => {
		const blocks: ReadonlyArray<Block> = [
			{ id: "t", type: "toc", content: [] },
			{ ...p("h", "Overview"), type: "heading1" },
			p("x", "Body"),
			h2("s", "  How it works "),
			{ ...p("e", " "), type: "heading3" },
			{ ...p("d", "Details"), type: "heading3" },
		]
		expect(headingsOf(blocks)).toEqual([
			{ id: "h", level: 1, text: "Overview" },
			{ id: "s", level: 2, text: "How it works" },
			{ id: "d", level: 3, text: "Details" },
		])
	})

	it("goes to Markdown as [TOC] and comes back as a table of contents", () => {
		const blocks: ReadonlyArray<Block> = [{ id: "t", type: "toc", content: [] }, h2("s", "Intro")]
		expect(toMarkdown(blocks)).toBe("[TOC]\n\n## Intro")
		expect(texts(fromMarkdown("[toc]\n\n## Intro", ids()))).toEqual(["toc:", "heading2:Intro"])
	})
})

describe("columns", () => {
	let n = 0
	const make = () => `n${++n}`
	const c = (id: string, text: string, column: number): Block => ({ ...p(id, text), column })
	const layout = (blocks: ReadonlyArray<Block>) => blocks.map((b) => (b.column === undefined ? b.id : `${b.id}@${b.column}`))

	it("finds runs: blocks with a column, in order of their columns; a lower column starts a new run", () => {
		const blocks = [p("a", "A"), c("b", "B", 0), c("c", "C", 0), c("d", "D", 1), p("e", "E"), c("f", "F", 1), c("g", "G", 0), c("h", "H", 1)]
		expect(columnRuns(blocks)).toEqual([
			{ start: 1, end: 4, columns: [[1, 2], [3]] },
			{ start: 5, end: 6, columns: [[5]] },
			{ start: 6, end: 8, columns: [[6], [7]] },
		])
	})

	it("puts columns of empty lines in place of an empty line, with a line below, and never inside columns", () => {
		const placed = insertColumns([p("a", "A"), p("e", "")], "e", 3, make)
		expect(placed.blocks.map((b) => b.column ?? "-")).toEqual(["-", 0, 1, 2, "-"])
		expect(placed.caret.block).toBe(placed.blocks[1]!.id)
		// asked from inside a run, the new columns go after it
		const inside = insertColumns(placed.blocks, placed.blocks[2]!.id, 2, make)
		expect(inside.blocks.map((b) => b.column ?? "-")).toEqual(["-", 0, 1, 2, 0, 1, "-"])
		expect(columnRuns(inside.blocks)).toHaveLength(2)
	})

	it("keeps Enter, Backspace and Delete inside a column", () => {
		const blocks = [c("a", "Left", 0), c("b", "Right", 1), p("z", "Below")]
		const entered = pressEnter(blocks, { anchor: { block: "a", offset: 4 }, focus: { block: "a", offset: 4 } }, make)
		expect(entered.blocks[1]!.column).toBe(0)
		// at the start of a column, text doesn't join the column before it
		expect(backspaceAtStart(blocks, "b").blocks).toEqual(blocks)
		expect(deleteAtEnd(blocks, "a").blocks).toEqual(blocks)
		// an empty line at a column's start goes away when the column keeps another line
		const withEmpty = [c("a", "Left", 0), c("e", "", 1), c("b", "Right", 1)]
		expect(layout(backspaceAtStart(withEmpty, "e").blocks)).toEqual(["a@0", "b@1"])
	})

	it("makes columns from a drop on a block's left or right edge", () => {
		const blocks = [p("a", "A"), p("b", "B"), p("z", "Z")]
		expect(layout(dropBeside(blocks, ["b"], "a", "right"))).toEqual(["a@0", "b@1", "z"])
		expect(layout(dropBeside(blocks, ["b"], "a", "left"))).toEqual(["b@0", "a@1", "z"])
		// beside a block in columns, a new column goes in there
		const run = [c("x", "X", 0), c("y", "Y", 1), p("z", "Z")]
		expect(layout(dropBeside(run, ["z"], "x", "right"))).toEqual(["x@0", "z@1", "y@2"])
		expect(layout(dropBeside(run, ["z"], "x", "left"))).toEqual(["z@0", "x@1", "y@2"])
		// a column's only block dropped beside its neighbour: the run keeps two columns
		expect(layout(dropBeside(run, ["x"], "y", "right"))).toEqual(["y@0", "x@1", "z"])
		// beside a run whose other column it was: that run keeps its column and takes the drop
		const two = [c("t", "T", 0), c("z", "Z", 1), c("l1", "L1", 0), c("l2", "L2", 0), c("r1", "R1", 1)]
		expect(layout(dropBeside(two, ["r1"], "l1", "left"))).toEqual(["t@0", "z@1", "r1@0", "l1@1", "l2@1"])
		// a run left with one column stacks, rather than run into the next run
		expect(layout(moveBlocksTo([c("t", "T", 0), c("z", "Z", 1), c("r", "R", 0), c("l", "L", 1)], ["z"], null, null))).toEqual(["t", "r@0", "l@1", "z"])
		// not beside itself, and not beside a nested block
		expect(dropBeside(blocks, ["a"], "a", "right")).toBe(blocks)
		expect(dropBeside([p("a", "A"), { ...p("k", "K"), indent: 1 }, p("b", "B")], ["b"], "k", "right")).toEqual([p("a", "A"), { ...p("k", "K"), indent: 1 }, p("b", "B")])
	})

	it("moves blocks into a column or out of columns, and unstacks a run", () => {
		const blocks = [p("a", "A"), c("b", "B", 0), c("d", "D", 1), p("z", "Z")]
		expect(layout(moveBlocksTo(blocks, ["a"], "d", 1))).toEqual(["b@0", "a@1", "d@1", "z"])
		// the last block of a column dragged out: the column goes, and one column left stacks
		expect(layout(moveBlocksTo(blocks, ["d"], null, null))).toEqual(["a", "b", "z", "d"])
		expect(layout(moveBlocksTo(blocks, ["b"], "d", 1))).toEqual(["a", "b", "d", "z"])
		const three = [c("x", "X", 0), c("y", "Y", 1), c("w", "W", 2)]
		expect(layout(moveBlocksTo(three, ["y"], "x", 0))).toEqual(["y@0", "x@0", "w@1"])
		expect(layout(unstackColumns(blocks, "d"))).toEqual(["a", "b", "d", "z"])
	})

	it("drops blocks at a depth: into a toggle, out of one, and only as deep as the block above allows", () => {
		const depths = (blocks: ReadonlyArray<Block>) => blocks.map((b) => `${b.id}${b.indent === undefined ? "" : `>${b.indent}`}`)
		const t: Block = { id: "t", type: "toggle", content: [{ text: "T" }] }
		const blocks: ReadonlyArray<Block> = [p("a", "A"), t, { ...p("k", "K"), indent: 1 }, p("d", "D")]
		// after the toggle's child, one level in goes into the toggle
		expect(dropDepths(blocks, ["a"], "d")).toEqual({ min: 0, max: 2 })
		expect(depths(moveBlocksTo(blocks, ["a"], "d", undefined, 1))).toEqual(["t", "k>1", "a>1", "d"])
		// past what the block above allows, it stops one level under it
		expect(depths(moveBlocksTo(blocks, ["a"], "d", undefined, 5))).toEqual(["t", "k>1", "a>2", "d"])
		// right where it is, only its depth changes; at the same depth nothing does
		expect(depths(moveBlocksTo(blocks, ["d"], "d", undefined, 1))).toEqual(["a", "t", "k>1", "d>1"])
		expect(moveBlocksTo(blocks, ["d"], "d", undefined, 0)).toBe(blocks)
		// between a toggle and its child, it can't step out past the child
		expect(dropDepths(blocks, ["d"], "k")).toEqual({ min: 0, max: 1 })
		expect(depths(moveBlocksTo(blocks, ["k"], "k", undefined, 0))).toEqual(["a", "t", "k", "d"])
		// a block moves with what's nested under it
		expect(depths(moveBlocksTo(blocks, ["t"], null, undefined, 1))).toEqual(["a", "d", "t>1", "k>2"])
		// nothing nests under a heading or a line that only links a page: beside it, at most
		const link = (id: string): Block => ({ id, type: "bulleted", content: [{ text: id, mention: { kind: "page", id, label: id } }] })
		const heading: Block = { id: "h", type: "heading2", content: [{ text: "H" }] }
		expect(dropDepths([heading, p("x", "X")], ["x"], null)).toEqual({ min: 0, max: 0 })
		expect(dropDepths([link("l1"), link("l2")], ["l2"], null)).toEqual({ min: 0, max: 0 })
		expect(depths(moveBlocksTo([link("l1"), link("l2")], ["l2"], "l2", undefined, 1))).toEqual(["l1", "l2"])
		expect(dropDepths([{ ...link("l1"), content: [{ text: "See " }, ...link("l1").content] }, p("x", "X")], ["x"], null)).toEqual({ min: 0, max: 1 })
	})

	it("puts new blocks between two of a run into the column before them", () => {
		const before = [c("b", "B", 0), c("d", "D", 1), p("z", "Z")]
		const pasted = [c("b", "B", 0), p("x", "X"), c("d", "D", 1), p("y", "Y"), p("z", "Z")]
		expect(layout(settleColumns(before, pasted))).toEqual(["b@0", "x@0", "d@1", "y", "z"])
	})
})

describe("linkMentions", () => {
	const ada = mentionRef("person", "ada", "Ada Lovelace")
	const page = mentionRef("page", "p1", "Launch plan", "/p/p1", "🚀")
	it("turns @Label back into its mention, in text and in a link to the page", () => {
		const content = linkMentions(parseInline("Ask **@Ada Lovelace** about [@Launch plan](/p/p1), not @Adam."), [ada, page])
		expect(content.filter((i) => i.mention !== undefined).map((i) => i.mention!.id)).toEqual(["ada", "p1"])
		expect(content.map((i) => i.text).join("")).toBe("Ask Ada Lovelace about Launch plan, not @Adam.")
	})
	it("leaves code as typed", () => {
		expect(linkMentions(parseInline("`@Ada Lovelace`"), [ada])[0]!.mention).toBeUndefined()
	})
})

describe("inline equations", () => {
	const range = (block: string, from: number, to: number) => ({ anchor: { block, offset: from }, focus: { block, offset: to } })
	it("`$x^2$` becomes an equation, kept as LaTeX", () => {
		const out = inlineShortcut([p("a", "so $x^2+y$")], { block: "a", offset: 10 }, () => "eq1")!
		const mention = out.blocks[0]!.content.find((i) => i.mention !== undefined)!.mention!
		expect(mention).toEqual({ kind: "math", id: "eq1", label: "x^2+y" })
		expect(isMath(mention)).toBe(true)
		expect(out.caret.offset).toBe(4)
	})
	it("a price, or a lone dollar sign, stays text", () => {
		expect(inlineShortcut([p("a", "costs $5-$")], { block: "a", offset: 10 })).toBeNull()
		expect(inlineShortcut([p("a", "$ 5 and $")], { block: "a", offset: 9 })).toBeNull()
	})
	it("selected text turns into one, across no more than a block", () => {
		const out = toInlineMath([p("a", "energy mc^2 here")], range("a", 7, 11), "eq9")!
		expect(out.blocks[0]!.content.map((i) => i.mention?.label ?? i.text)).toEqual(["energy ", "mc^2", " here"])
		expect(toInlineMath([p("a", "x"), p("b", "y")], { anchor: { block: "a", offset: 0 }, focus: { block: "b", offset: 1 } }, "e")).toBeNull()
	})
	it("editing finds the equation by its id and changes only its LaTeX", () => {
		const made = toInlineMath([p("a", "a b c")], range("a", 2, 3), "eq1")!.blocks
		const edited = editInlineMath(made, "eq1", String.raw`\frac{a}{b}`)
		expect(edited[0]!.content.find((i) => i.mention !== undefined)!.mention!.label).toBe(String.raw`\frac{a}{b}`)
		expect(edited[0]!.content.map((i) => i.text).join("")).toBe(String.raw`a \frac{a}{b} c`)
	})
})
