import { describe, expect, it } from "vitest"
import { catalog } from "../scripts/catalog.ts"
import { starters } from "../scripts/starters.ts"
import { installation } from "../www/src/guides.ts"
import { allPaths, itemGuides, pageAt, redirectsFile, robotsTxt, sitemapPaths, sitemapXml } from "../www/src/pages.ts"
import { templateRouteAt } from "../www/src/templateRoots.ts"

describe("site pages", () => {
	it("prerenders every known page and nothing unknown", () => {
		for (const path of allPaths) expect(pageAt(path).kind, path).not.toBe("not-found")
		const slugs = Object.values(catalog).flatMap((entries) => Object.keys(entries))
		for (const slug of slugs) {
			// an item documented by a guide has no page of its own: its address redirects to the guide
			if (Object.hasOwn(itemGuides, slug)) expect(allPaths).not.toContain(`/docs/components/${slug}`)
			else expect(allPaths).toContain(`/docs/components/${slug}`)
		}
		for (const slug of Object.keys(starters)) expect(allPaths).toContain(`/blocks/${slug}`)
		expect(new Set(allPaths).size).toBe(allPaths.length)
	})

	it("serves a screen inside a template's full preview as that preview, keeping its fixtures' own pages", () => {
		expect(pageAt("/blocks/email/preview/mail/inbox/42")).toMatchObject({ path: "/blocks/email", kind: "preview", index: false })
		const rules = redirectsFile().trim().split("\n")
		expect(rules).toContain("/blocks/email/preview/* /blocks/email/preview 200")
		expect(rules).toContain("/docs/components/testing /docs/testing 301")
		expect(rules).toContain("/templates /blocks#starters 301")
		expect(rules.indexOf("/blocks/email/preview/worst /blocks/email/preview/worst 200")).toBeLessThan(rules.indexOf("/blocks/email/preview/* /blocks/email/preview 200"))
		expect(templateRouteAt("email", "/mail/inbox/42")).toMatchObject({ _tag: "Thread", params: { box: "inbox", id: "42" } })
		expect(templateRouteAt("issue-tracker", "/")).toMatchObject({ _tag: "Issues" })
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
		expect(pageAt("/docs")).toMatchObject({ path: "/docs", index: true })
		expect(pageAt("/blocks/tables/preview")).toMatchObject({ path: "/blocks/tables", index: false })
		expect(sitemapPaths()).not.toContain("/blocks/tables/preview")
		expect(sitemapXml()).toContain("<loc>https://uicontext.com/docs/components/input</loc>")
		expect(sitemapPaths()).toContain("/docs/ai-interfaces")
		expect(robotsTxt()).toContain("Sitemap: https://uicontext.com/sitemap.xml")
	})

	it("tells a native install how to turn on the pointer events pinch needs", () => {
		const text = JSON.stringify(installation)
		expect(text).toContain("RCTSetDispatchW3CPointerEvents(true)")
		expect(text).toContain("ReactFeatureFlags.dispatchPointerEvents = true")
	})
})
