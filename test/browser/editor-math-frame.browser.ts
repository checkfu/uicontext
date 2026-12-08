import { Schema } from "effect"
import { Html } from "effect/ui/html"
import { afterEach, describe, expect, it } from "vitest"
import { page } from "vitest/browser"
import { Block } from "../../src/Blocks.ts"
import { Editor } from "../../src/Editor.ts"
import { only } from "../../src/Emit.ts"
import { BlocksView } from "../../src/EditorBlocks.ts"
import { find, mount } from "./harness.ts"

// Equations and framed pages in a real browser: an equation is typeset (fraction, root, scripts) in the
// editor and in the read-only view and keeps its source for reading aloud; source the subset can't
// read shows as written; a web page shows in a sandboxed frame, and only over https.

const blocks: ReadonlyArray<Block> = [
	{ id: "m", type: "embed", content: [], embed: { kind: "equation", id: "m", title: "Equation", detail: "x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}", media: "math" } },
	{ id: "u", type: "embed", content: [], embed: { kind: "equation", id: "u", title: "Equation", detail: "\\unknowncommand{x}", media: "math" } },
	{ id: "f", type: "embed", content: [], embed: { kind: "video", id: "f", title: "Intro", href: "https://www.youtube.com/embed/abc", media: "frame" } },
	{ id: "h", type: "embed", content: [], embed: { kind: "page", id: "h", title: "Plain http", href: "http://example.com/x", media: "frame" } },
	{ id: "j", type: "embed", content: [], embed: { kind: "page", id: "j", title: "Script", href: "javascript:alert(1)", media: "frame" } },
	{ id: "t", type: "paragraph", content: [{ text: "After" }] },
	{ id: "i", type: "paragraph", content: [{ text: "Energy " }, { text: "\\frac{a}{b}", mention: { kind: "math", id: "e1", label: "\\frac{a}{b}" } }, { text: " in a line" }] },
]

const Host = Html.component({ name: "MathHost", model: Schema.Struct({}), message: Schema.Never }).make({
	init: () => ({}),
	update: {},
	view: (h) =>
		h.div.children(
			h.section.attrs({ id: "live" }).children(
				Editor(h, {
					key: "doc",
					props: { id: "doc", label: "Page", blocks },
					// the page answers nothing: this test only looks
					onEmit: only({}),
				}),
			),
			h.section.attrs({ id: "read" }).children(BlocksView(h, { blocks, label: "Read-only page" })),
		),
})

let dispose = async () => {}
afterEach(() => dispose())

describe("equations and framed pages", () => {
	it("typeset an equation, show unreadable source as written, and frame only https pages in a sandbox", async () => {
		const mounted = mount(Host, {})
		dispose = mounted.dispose
		for (const where of ["#live", "#read"]) {
			const equation = await find<HTMLElement>(mounted.root, `${where} [data-block="m"]`)
			expect(equation.getAttribute("role")).toBe("math")
			expect(equation.getAttribute("aria-label")).toBe("x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}")
			// the formula is laid out: the fraction's two parts, the radical and the superscript are elements, and no TeX shows
			expect(equation.textContent).toContain("√")
			expect(equation.textContent).toContain("±")
			expect(equation.textContent).not.toContain("\\frac")
			expect(equation.querySelectorAll("sup").length).toBe(1)
			const spans = Array.from(equation.querySelectorAll<HTMLElement>("span"))
			const top = spans.find((s) => s.textContent === "−b±√b2−4ac")
			const bottom = spans.find((s) => s.textContent === "2a")
			expect(top).toBeDefined()
			expect(bottom).toBeDefined()
			expect(top!.getBoundingClientRect().bottom).toBeLessThanOrEqual(bottom!.getBoundingClientRect().top + 1)
			// what the subset can't read is shown as written, not guessed
			const raw = mounted.root.querySelector(`${where} [data-block="u"]`)
			expect(raw?.textContent).toContain("\\unknowncommand{x}")
			// to look at (left out of the repository)
			await page.screenshot({ path: `../../.vitest/math-${where.slice(1)}.png`, element: mounted.root.querySelector<HTMLElement>(where)! })
			// a page over https shows in a sandboxed frame with no access to the page around it
			const frame = mounted.root.querySelector<HTMLIFrameElement>(`${where} [data-block="f"] iframe`)
			expect(frame?.getAttribute("src")).toBe("https://www.youtube.com/embed/abc")
			expect(frame?.getAttribute("sandbox")).toContain("allow-scripts")
			expect(frame?.getAttribute("sandbox")).not.toContain("allow-top-navigation")
			expect(frame?.title).toBe("Intro")
			expect(frame?.referrerPolicy).toBe("strict-origin-when-cross-origin")
			// plain http and javascript: addresses never load
			expect(mounted.root.querySelector(`${where} [data-block="h"] iframe`)).toBeNull()
			expect(mounted.root.querySelector(`${where} [data-block="j"] iframe`)).toBeNull()
			expect(mounted.root.querySelector(`${where} [data-block="j"] a`)).toBeNull()
		}
	})

	it("typesets an equation inside a line of text, keeping its LaTeX to read and to edit", async () => {
		const mounted = mount(Host, {})
		dispose = mounted.dispose
		for (const where of ["#live", "#read"]) {
			const line = await find<HTMLElement>(mounted.root, `${where} [data-block="i"]`)
			const equation = line.querySelector<HTMLElement>("[data-mention='math']")!
			expect(equation.getAttribute("role")).toBe("math")
			expect(equation.getAttribute("aria-label")).toBe("\\frac{a}{b}")
			expect(equation.getAttribute("data-id")).toBe("e1")
			expect(equation.textContent).not.toContain("\\frac")
			expect(line.textContent).toContain("in a line")
		}
	})
})
