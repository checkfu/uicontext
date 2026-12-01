// IndexNow ping after a production deploy: submits every URL in the deployed sitemap to
// https://api.indexnow.org/indexnow, which shares it with Bing, Yandex and the other IndexNow engines.
// The sitemap has no <lastmod>, so there is nothing to diff: every URL goes (IndexNow allows 10,000 per
// request). The key is public by design and served as /<KEY>.txt from www/public.
//
// Usage: bun scripts/indexnow.ts [sitemap path or URL, default www/dist/sitemap.xml] [--dry-run]
//
// Best-effort: IndexNow or network trouble is logged as a GitHub Actions warning and the script still
// exits 0, so indexing can never fail a deploy (the workflow step also sets continue-on-error).
import { readFile } from "node:fs/promises"

export const host = "uicontext.com"
export const key = "f633622aea9255c89345fb5fd445bc56"
export const maxUrls = 10_000
const endpoint = "https://api.indexnow.org/indexnow"

const unescapeXml = (text: string) =>
	text
		.replaceAll("&lt;", "<")
		.replaceAll("&gt;", ">")
		.replaceAll("&quot;", '"')
		.replaceAll("&apos;", "'")
		.replaceAll("&amp;", "&")

/** Every <loc> in a urlset on this host; IndexNow rejects a whole batch that has an off-host URL. */
export const sitemapUrls = (xml: string): Array<string> =>
	[...xml.matchAll(/<url>[\s\S]*?<loc>\s*([\s\S]*?)\s*<\/loc>[\s\S]*?<\/url>/gu)]
		.map((match) => unescapeXml(match[1] ?? ""))
		.filter((url) => URL.canParse(url) && new URL(url).host === host)

export const chunk = <A>(items: ReadonlyArray<A>, size: number): Array<Array<A>> =>
	Array.from({ length: Math.ceil(items.length / size) }, (_, index) => items.slice(index * size, (index + 1) * size))

const warn = (message: string) => console.log(`::warning::indexnow: ${message}`)

const readSitemap = async (source: string) => {
	if (!/^https?:\/\//u.test(source)) return readFile(source, "utf8")
	const response = await fetch(source, { signal: AbortSignal.timeout(30_000) })
	if (!response.ok) throw new Error(`GET ${source} -> HTTP ${response.status}`)
	return response.text()
}

/** 200 and 202 are success; anything else (422 bad URLs, 403 key not verified, 429) only warns. */
const submit = async (urlList: ReadonlyArray<string>) => {
	const response = await fetch(endpoint, {
		method: "POST",
		headers: { "content-type": "application/json; charset=utf-8" },
		body: JSON.stringify({ host, key, keyLocation: `https://${host}/${key}.txt`, urlList }),
		signal: AbortSignal.timeout(30_000),
	})
	if (response.status === 200 || response.status === 202) {
		console.log(`indexnow: HTTP ${response.status}, submitted ${urlList.length} URL(s)`)
		return
	}
	const body = await response.text().catch(() => "")
	warn(`HTTP ${response.status} for ${urlList.length} URL(s) ${body.slice(0, 500)}`.trim())
}

const main = async (args: ReadonlyArray<string>) => {
	const source = args.find((arg) => !arg.startsWith("--")) ?? "www/dist/sitemap.xml"
	const urls = sitemapUrls(await readSitemap(source))
	if (urls.length === 0) return warn(`no ${host} URLs in ${source}`)
	if (args.includes("--dry-run")) {
		console.log(`indexnow: dry run, would submit ${urls.length} URL(s):\n${urls.join("\n")}`)
		return
	}
	for (const batch of chunk(urls, maxUrls)) await submit(batch)
}

if (import.meta.main) {
	await main(process.argv.slice(2)).catch((error: unknown) =>
		warn(error instanceof Error ? error.message : String(error)),
	)
}
