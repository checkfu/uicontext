import { describe, expect, it } from "vitest"
import { frameSrc, makeBlock, toMarkdown } from "../src/Blocks.ts"
import { flatten, parseTex } from "../src/Tex.ts"
import { layTex, type TexKit } from "../src/EditorBlocks.ts"

describe("typeset math", () => {
	it("reads the TeX people write by hand", () => {
		const cases: ReadonlyArray<readonly [string, string]> = [
			["E = mc^2", "E=mc^2"],
			["\\frac{a+b}{2}", "(a+b)/(2)"],
			["x_i^2 + y_i^2", "x_i^2+y_i^2"],
			["\\sqrt{x^2 + 1}", "√(x^2+1)"],
			["\\alpha \\leq \\beta", "α≤β"],
			["\\sum_{i=1}^{n} i", "∑_i=1^n i"],
			["\\int_0^1 x\\,dx", "∫_0^1 x dx"],
			["\\text{area} = \\pi r^2", "area=πr^2"],
		]
		for (const [source, plain] of cases) {
			const tex = parseTex(source)
			expect(tex, source).toBeDefined()
			expect(flatten(tex!).replaceAll(" ", "").replaceAll("−", "-"), source).toBe(plain.replaceAll(" ", ""))
		}
	})

	it("reads matrices, roots with an index and accents", () => {
		expect(parseTex("\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}")).toMatchObject({ _tag: "matrix", open: "(", close: ")" })
		expect(parseTex("\\sqrt[3]{8}")).toMatchObject({ _tag: "sqrt", index: { _tag: "text", text: "3" } })
		expect(parseTex("\\vec{v}")).toMatchObject({ _tag: "over", mark: "→" })
	})

	it("says so when the source is outside the subset or broken, instead of guessing", () => {
		expect(parseTex("\\unknowncommand{x}")).toBeUndefined()
		expect(parseTex("\\frac{1}")).toBeUndefined()
		expect(parseTex("{a")).toBeUndefined()
		expect(parseTex("a^")).toBeUndefined()
		expect(parseTex("a^b^c")).toBeUndefined()
		expect(parseTex("   ")).toBeUndefined()
		expect(parseTex("x".repeat(5000))).toBeUndefined()
		expect(parseTex("{".repeat(200) + "x" + "}".repeat(200))).toBeUndefined()
	})

	it("exports an equation block as $$ in Markdown", () => {
		const block = makeBlock("e", "embed", [], { embed: { kind: "equation", id: "e", title: "Equation", detail: "E=mc^2", media: "math" } })
		expect(toMarkdown([block])).toContain("$$E=mc^2$$")
	})
})

describe("framed pages", () => {
	it("allow https addresses only", () => {
		expect(frameSrc("https://www.youtube.com/embed/abc")).toBe("https://www.youtube.com/embed/abc")
		expect(frameSrc("  https://player.vimeo.com/video/1  ")).toBe("https://player.vimeo.com/video/1")
		for (const bad of ["http://example.com", "javascript:alert(1)", "data:text/html,<script>1</script>", "//evil.example", "/local/path", "https://", "https:///x", "file:///etc/passwd", ""]) {
			expect(frameSrc(bad), bad).toBeUndefined()
		}
	})

	it("stacks a sum's limits above and below it on its own line, and beside it in a line of text", () => {
		// a kit that writes the layout as text: [tag:children]
		const kit: TexKit<string> = { node: (tag, styles, children) => `[${tag}${styles.length > 0 ? "*" : ""}:${children.join("")}]`, text: (value) => value }
		const tex = parseTex("\\sum_{i=1}^{n} k")!
		const display = layTex(kit, tex, true)
		const inline = layTex(kit, tex)
		// display: n, then ∑, then i=1, in one column; no sup or sub
		expect(display).not.toMatch(/\[su[pb]/u)
		expect(display).toMatch(/n.*∑.*i.*=.*1/u)
		expect(inline).toMatch(/\[sup\*?:.*n/u)
		// an integral keeps its limits beside it either way
		expect(layTex(kit, parseTex("\\int_0^1 x")!, true)).toMatch(/\[sub/u)
	})
})

