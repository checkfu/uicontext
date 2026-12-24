import { describe, expect, it } from "@effect/vitest"
import { Schema } from "effect"
import { breakLine, indent, outdent, type TextEdit } from "../src/CodeInput.core.ts"
import { type CodeToken, lineTokens, sourceLines, tokenize } from "../src/domain/Syntax.ts"
import { DeployConfig } from "../www/src/examples/code-input/demo.ts"
import { QueryAndScript } from "../www/src/examples/code-input/states.ts"
import { CodeInputWorstCase } from "../www/src/examples/code-input/worst-case.ts"
import { ssr } from "./kit-harness.ts"

/** Text with its selection as `[` and `]`, or its caret as `|`. */
const read = (marked: string) => {
	const text = marked.replace(/[[\]|]/gu, "")
	const caret = marked.indexOf("|")
	return caret === -1 ? { text, start: marked.indexOf("["), end: marked.indexOf("]") - 1 } : { text, start: caret, end: caret }
}
const after = (marked: string, edit: (text: string, start: number, end: number) => TextEdit | null) => {
	const { text, start, end } = read(marked)
	const made = edit(text, start, end)
	if (made === null) return null
	const next = text.slice(0, made.from) + made.text + text.slice(made.to)
	return made.start === made.end ? `${next.slice(0, made.start)}|${next.slice(made.start)}` : `${next.slice(0, made.start)}[${next.slice(made.start, made.end)}]${next.slice(made.end)}`
}
const tab = (marked: string, unit = "  ") => after(marked, (text, start, end) => indent(text, start, end, unit))
const back = (marked: string, unit = "  ") => after(marked, (text, start, end) => outdent(text, start, end, unit))

describe("code edits", () => {
	it("types up to the next stop at a caret", () => {
		expect(tab("|a")).toBe("  |a")
		expect(tab("x\na|b")).toBe("x\na |b")
		expect(tab("a|b", "\t")).toBe("a\t|b")
	})

	it("indents the lines a selection touches, and not one it only reaches the start of", () => {
		expect(tab("a[b\nc]d\ne")).toBe("  a[b\n  c]d\ne")
		expect(tab("[ab\n]cd")).toBe("[  ab\n]cd")
		expect(tab("[ab\n\ncd]", "\t")).toBe("[\tab\n\n\tcd]")
		expect(tab("x\n[\n]y")).toBeNull()
	})

	it("takes one indent off, spaces or a tab, and keeps the caret on its line", () => {
		expect(back("    a|b")).toBe("  a|b")
		expect(back("x\n |  a")).toBe("x\n| a")
		expect(back(" [a\n\tb\nc]")).toBe("[a\nb\nc]")
		expect(back("   a|", "\t")).toBe(" a|")
		expect(back("a|b")).toBeNull()
	})

	it("starts a line with the indentation before the caret", () => {
		expect(after("  a|b", breakLine)).toBe("  a\n  |b")
		expect(after("\t a[b]c", breakLine)).toBe("\t a\n\t |c")
		expect(after(" |  a", breakLine)).toBe(" \n |  a")
		expect(after("  a\nb|", breakLine)).toBeNull()
	})

	it.prop("puts an indented selection back with one outdent", [Schema.Array(Schema.Literals(["a", "  b", "\tc", "", " d"])), Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 40 })), Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 40 }))], ([lines, from, length]) => {
		const text = lines.join("\n")
		const start = Math.min(from, text.length)
		const end = Math.min(start + length, text.length)
		const made = start === end ? null : indent(text, start, end, "  ")
		if (made === null) return
		const next = text.slice(0, made.from) + made.text + text.slice(made.to)
		const undone = outdent(next, made.start, made.end, "  ")
		expect(undone && next.slice(0, undone.from) + undone.text + next.slice(undone.to)).toBe(text)
		expect(undone && [undone.start, undone.end]).toEqual([start, end])
	})
})

describe("lines colored alone", () => {
	const joined = (tokens: ReadonlyArray<CodeToken>) => tokens.reduce<Array<CodeToken>>((all, token) => {
		const last = all.at(-1)
		return last?.kind === token.kind ? [...all.slice(0, -1), { kind: last.kind, text: last.text + token.text }] : [...all, token]
	}, [])
	const pieces = ["/*", "*/", "`", "\n", "\"", "'", "//", "--", " a", "const ", "1", "select ", "\\", "."] as const

	it.prop("keep every letter, whatever they start and end inside of", [Schema.Array(Schema.Literals(pieces)), Schema.Literals(["ts", "json", "sql", "sh", "text"])], ([parts, language]) => {
		const source = parts.join("")
		const lines = sourceLines(source, language).map((line) => lineTokens(line, language))
		expect(lines.map((line) => line.map((token) => token.text).join("")).join("\n")).toBe(source)
	})

	it("get the colors they have in the whole text", () => {
		const source = "/* one\ntwo */ const a = `x\n${b}\ny` + 1 // `\nlet c = \"/*\"\nd()"
		expect(sourceLines(source, "ts").map((line) => lineTokens(line, "ts"))).toEqual(tokenize(source, "ts").map(joined))
	})

	it("color SQL, with keywords in either case", () => {
		expect(sourceLines("Select count(id) -- all\nfrom t where n = 'it''s'", "sql").map((line) => lineTokens(line, "sql").filter(({ kind }) => kind !== "plain"))).toEqual([
			[{ kind: "keyword", text: "Select" }, { kind: "function", text: "count" }, { kind: "comment", text: "-- all" }],
			[{ kind: "keyword", text: "from" }, { kind: "keyword", text: "where" }, { kind: "string", text: "'it''s'" }],
		])
	})
})

describe("code input", () => {
	const area = (html: string, id: string) => new RegExp(`<textarea[^>]*id="${id}"[^>]*>`, "u").exec(html)?.[0] ?? ""

	it("is a textarea with its field's label and description, and how to leave it", async () => {
		const html = await ssr(DeployConfig, {})
		expect(html).toContain('for="deploy-config"')
		expect(area(html, "deploy-config")).toContain('aria-describedby="deploy-config-description deploy-config-keys"')
		expect(html).toContain("To leave, press Escape, then Tab.")
	})

	it("reads a warning with the field, without calling it invalid, and leaves Tab alone when read-only", async () => {
		const html = await ssr(QueryAndScript, {})
		expect(area(html, "owed-query")).toContain('aria-describedby="owed-query-problems owed-query-keys"')
		expect(area(html, "owed-query")).not.toContain("aria-invalid")
		expect(html).toContain("Line 1, warning: There’s no limit")
		expect(area(html, "last-run")).not.toContain("aria-describedby")
	})

	it("writes out three problems and counts the rest", async () => {
		const html = await ssr(CodeInputWorstCase, {})
		expect(html).toContain("2 more")
		expect(html).toContain('aria-invalid="true"')
	})
})
