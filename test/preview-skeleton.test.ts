import { readFileSync } from "node:fs"
import { runInNewContext } from "node:vm"
import { HtmlServer } from "effect/ui/html"
import { Effect } from "effect"
import { describe, expect, it } from "vitest"
import { previewAt, StandaloneStarter } from "../www/src/Starters.ts"

// a budget of 0 renders before the template's code arrives; the default 500 ms let a fast machine load it
const render = (props: { readonly slug: "issue-tracker" | "team-chat"; readonly at?: string }) =>
	Effect.runPromise(HtmlServer.renderToHtml(StandaloneStarter, props, { budget: 0 })).then(({ html }) => html)

describe("a template's preview before its code arrives", () => {
	it("draws the app's frame and grey rows, not a line of text", async () => {
		for (const slug of ["issue-tracker", "team-chat"] as const) {
			const html = await render({ slug })
			expect(html).toContain("data-preview-skeleton")
			expect(html).toContain("Loading preview")
			expect(html).not.toContain("Loading preview…")
		}
	})

	it("covers a linked screen's hidden first screen until the page is live", async () => {
		const html = await render({ slug: "issue-tracker", at: "/cycles" })
		// the template's own placeholder and the cover over it
		expect(html.match(/data-preview-skeleton/gu)?.length).toBeGreaterThanOrEqual(2)
		// index.html hides the first screen's markup, never the placeholder
		expect(readFileSync("www/index.html", "utf8")).toContain("> :not([data-preview-skeleton]) { visibility: hidden }")
	})

	// index.html's head script, run against a URL: the rule it adds, if any
	const headRule = (url: string): string | undefined => {
		const script = /<script>([\s\S]*?)<\/script>/u.exec(readFileSync("www/index.html", "utf8"))?.[1] ?? ""
		const { pathname, search } = new URL(url, "https://example.test")
		const added: Array<{ textContent: string }> = []
		runInNewContext(script, {
			location: { pathname, search },
			URLSearchParams,
			CSS: { escape: (s: string) => s.replace(/[^\w-]/gu, (c) => `\\${c}`) },
			localStorage: { getItem: () => null },
			matchMedia: () => ({ matches: false }),
			navigator: { userAgent: "", platform: "" },
			document: { documentElement: { dataset: {} }, querySelectorAll: () => [], createElement: () => ({ textContent: "" }), head: { append: (node: { textContent: string }) => added.push(node) } },
		})
		return added[0]?.textContent
	}
	// what the rule's selector matches: a box marked with another page than the URL's
	const hides = (rule: string | undefined, at: string) =>
		rule !== undefined && !rule.includes(`[data-preview-at="${at.replace(/[^\w-]/gu, (c) => `\\${c}`)}"]`)

	it("hides the plain sample the server drew for a preview asked for a fixture, until the page is live", () => {
		const slug = "issue-tracker"
		const url = "/blocks/issue-tracker/preview?fixture=huge"
		const rule = headRule(url)
		expect(hides(rule, previewAt(slug, undefined))).toBe(true)
		expect(hides(rule, previewAt(slug, undefined, { path: "/blocks/issue-tracker/preview", search: "?fixture=huge" }))).toBe(false)
		// a plain preview and a prerendered fixture page show the server's markup as it is
		expect(headRule("/blocks/issue-tracker/preview")).toBeUndefined()
		expect(hides(headRule("/blocks/issue-tracker/preview/worst"), previewAt(slug, "worst"))).toBe(false)
		// a linked screen still waits for its own screen, with or without a fixture
		expect(hides(headRule("/blocks/issue-tracker/preview/cycles"), previewAt(slug, undefined))).toBe(true)
		const linked = headRule("/blocks/issue-tracker/preview/cycles?fixture=huge")
		expect(hides(linked, previewAt(slug, undefined, { path: "/blocks/issue-tracker/preview/cycles", search: "?fixture=huge" }))).toBe(false)
	})
})
