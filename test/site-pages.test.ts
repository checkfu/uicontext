import { describe, expect, it } from "vitest"
import { catalog } from "../scripts/catalog.ts"
import { starters } from "../scripts/starters.ts"
import { allPaths, llmsTxt, pageAt, robotsTxt, sitemapPaths, sitemapXml } from "../www/src/pages.ts"

describe("site pages", () => {
	it("prerenders every known page and nothing unknown", () => {
		for (const path of allPaths) expect(pageAt(path).kind, path).not.toBe("not-found")
		const slugs = Object.values(catalog).flatMap((entries) => Object.keys(entries))
		for (const slug of slugs) expect(allPaths).toContain(`/docs/components/${slug}`)
		for (const slug of Object.keys(starters)) expect(allPaths).toContain(`/blocks/${slug}`)
		expect(new Set(allPaths).size).toBe(allPaths.length)
	})

	it("reads unknown paths as not found", () => {
		for (const path of ["/nope", "/docs/components/nope", "/blocks/nope", "/blocks/tables/extra", "/docs/components/button/x"]) {
			expect(pageAt(path)).toMatchObject({ kind: "not-found", index: false })
		}
	})

	it("gives each indexed page its own title, description and canonical path", () => {
		const pages = sitemapPaths().map(pageAt)
		expect(new Set(pages.map((page) => page.title)).size).toBe(pages.length)
		expect(new Set(pages.map((page) => page.description)).size).toBe(pages.length)
		for (const page of pages) expect(pageAt(page.path).path).toBe(page.path)
	})

	it("keeps duplicates and previews out of the sitemap", () => {
		expect(pageAt("/docs")).toMatchObject({ path: "/", index: false })
		expect(pageAt("/blocks/tables/preview")).toMatchObject({ path: "/blocks/tables", index: false })
		expect(sitemapPaths()).not.toContain("/blocks/tables/preview")
		expect(sitemapXml()).toContain("<loc>https://uicontext.com/docs/components/form-controls</loc>")
		expect(sitemapPaths()).toContain("/docs/ai-interfaces")
		expect(robotsTxt()).toContain("Sitemap: https://uicontext.com/sitemap.xml")
		const llms = llmsTxt()
		expect(llms.startsWith("# UiContext\n")).toBe(true)
		for (const path of sitemapPaths().filter((p) => p !== "/")) expect(llms).toContain(`(https://uicontext.com${path})`)
	})
})
