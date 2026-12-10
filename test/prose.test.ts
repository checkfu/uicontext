import { describe, expect, it } from "vitest"
import { CitedProse } from "../src/Cite.ts"
import { Prose } from "../src/Prose.ts"
import { serverHtml } from "./kit-harness.ts"

// Prose takes extra Markdown views merged over its own, so views built on it keep its styles.

const classOf = (html: string, tag: string) => html.match(new RegExp(`<${tag} [^>]*class="([^"]*)"`, "u"))?.[1]

describe("Prose", () => {
	it("merges extra views over its own and keeps its styles on the rest", async () => {
		const plain = await serverHtml((h) => Prose(h, "Hello **there**\n\n`x`"))
		const extra = await serverHtml((h) =>
			Prose(h, "Hello **there**\n\n`x`", { views: { Strong: (h, _s, content) => h.mark.children(...content) } }),
		)
		expect(extra).toContain("<mark>there</mark>")
		expect(plain).toContain("<strong>there</strong>")
		expect(classOf(extra, "p")).toBe(classOf(plain, "p"))
		expect(classOf(extra, "code")).toBe(classOf(plain, "code"))
	})

	it("links a plain web address, without the sentence's last full stop", async () => {
		const html = await serverHtml((h) => Prose(h, "See https://docs.example/plan. Or [the log](https://ci.example/1), `https://code.example`"))
		expect(html).toMatch(/<a href="https:\/\/docs.example\/plan"[^>]*>https:\/\/docs.example\/plan<\/a>\./u)
		expect(html).toMatch(/<a href="https:\/\/ci.example\/1"[^>]*>the log<\/a>/u)
		expect(html).not.toContain('href="https://code.example"')
	})

	it("renders Markdown as elements, never as HTML", async () => {
		const html = await serverHtml((h) => Prose(h, "<img src=x onerror=alert(1)>"))
		expect(html).not.toContain("<img")
	})

	it("is what CitedProse renders with: the same paragraph styles, with chips for markers", async () => {
		const citations = [{ id: "s1", label: "1", title: "Q3 forecast" }]
		const plain = await serverHtml((h) => Prose(h, "Up 12%."))
		const cited = await serverHtml((h) => CitedProse(h, "Up 12% [1].", citations))
		expect(classOf(cited, "p")).toBe(classOf(plain, "p"))
		expect(cited).toContain('aria-label="Source 1: Q3 forecast"')
	})

	it("keeps the rest as Markdown when one link has an unsafe target, and drops only that target", async () => {
		const html = await serverHtml((h) => Prose(h, "**Steps**: try [this fix](javascript:alert(document.cookie)) now.\n\n- one"))
		expect(html).toContain("<strong>Steps</strong>")
		expect(html).toContain("this fix")
		expect(html).not.toContain("javascript")
		expect(html).toMatch(/<li[^>]*>/u)
	})

	it("keeps an ordered list's first number, and wraps a table in a frame that scrolls", async () => {
		const html = await serverHtml((h) => Prose(h, "3. Deploy\n4. Watch\n\n| A | B |\n| :- | -: |\n| x | 12 |"))
		expect(html).toMatch(/<ol [^>]*start="3"/u)
		expect(html).toMatch(/<div [^>]*role="region"[^>]*><table/u)
		expect(html).toMatch(/<th [^>]*scope="col"/u)
	})

	it("draws images with their description, loaded lazily", async () => {
		const html = await serverHtml((h) => Prose(h, "![Queue depth over a week](https://example.com/q.png)"))
		expect(html).toMatch(/<img [^>]*alt="Queue depth over a week"[^>]*loading="lazy"|<img [^>]*loading="lazy"[^>]*alt="Queue depth over a week"/u)
	})
})
