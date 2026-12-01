import { readFile } from "node:fs/promises"
import { describe, expect, it } from "vitest"
import { chunk, host, key, maxUrls, sitemapUrls } from "../scripts/indexnow.ts"
import { sitemapXml } from "../www/src/pages.ts"

describe("IndexNow", () => {
	it("serves exactly the key from www/public", async () => {
		expect(key).toMatch(/^[0-9a-f]{32}$/u)
		const body = await readFile(new URL(`../www/public/${key}.txt`, import.meta.url), "utf8")
		expect(body.trim()).toBe(key)
	})

	it("reads every canonical page from the site's sitemap", () => {
		const urls = sitemapUrls(sitemapXml())
		expect(urls).toContain(`https://${host}/`)
		expect(urls).toContain(`https://${host}/docs/components/form-controls`)
		expect(urls.every((url) => new URL(url).host === host)).toBe(true)
	})

	it("drops off-host URLs and unescapes entities", () => {
		const xml = `<urlset><url><loc>https://${host}/a?x=1&amp;y=2</loc></url><url><loc>https://www.${host}/</loc></url></urlset>`
		expect(sitemapUrls(xml)).toEqual([`https://${host}/a?x=1&y=2`])
	})

	it("respects the per-request cap", () => {
		const urls = Array.from({ length: maxUrls + 1 }, (_, index) => String(index))
		expect(chunk(urls, maxUrls).map((batch) => batch.length)).toEqual([maxUrls, 1])
	})
})
