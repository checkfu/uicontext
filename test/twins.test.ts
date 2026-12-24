import { readFileSync } from "node:fs"
import { beforeAll, describe, expect, it } from "vitest"
import { backendSource, displaySource } from "../www/src/exampleText.ts"
import { allPaths, pageAt, siteUrl, twinPath, twinPaths } from "../www/src/pages.ts"
import { fullLimit, llmsPaths, twinFiles } from "../www/src/twins.ts"

// The Markdown twins agents read: one for every page, plain Markdown, code copied exactly from the
// files it names, and links that lead somewhere.

const root = new URL("../", import.meta.url)

let files: ReadonlyMap<string, string>
beforeAll(async () => {
	files = await twinFiles()
}, 60_000)

const twins = () => [...files].filter(([path]) => path.endsWith(".md"))

/** Fenced blocks: their info string and body. Fences grow to hold backticks, so match their length. */
const fences = (text: string) =>
	[...text.matchAll(/^(`{3,})([^\n]*)\n([\s\S]*?)\n\1$/gmu)].map((match) => ({ info: match[2]!, body: match[3]! }))

/** The text outside code: fenced blocks and inline code removed. */
const prose = (text: string) => text.replace(/^(`{3,})[^\n]*\n[\s\S]*?\n\1$/gmu, "").replace(/(`+)[^`]*?\1/gu, "")

describe("Markdown twins", () => {
	it("gives every prerendered page a twin", () => {
		for (const path of allPaths) {
			const twin = twinPath(path)
			expect(twin, path).toBeDefined()
			expect(files.has(twin!), `${path} → ${twin}`).toBe(true)
		}
		expect(twinPath("/docs/components/button")).toBe("/docs/components/button.md")
		expect(twinPath("/blocks/email/preview/worst")).toBe("/blocks/email.md")
		expect(twinPath("/nope")).toBeUndefined()
		expect(twins().map(([path]) => path).sort()).toEqual([...twinPaths].sort())
	})

	it("starts each twin with a title, a one-line description and its page", () => {
		for (const [path, text] of twins()) {
			const [title, , description, , page] = text.split("\n")
			expect(title, path).toMatch(/^# \S/u)
			expect(description, path).toMatch(/^> \S/u)
			expect(page, path).toMatch(/^Page: https:\/\/uicontext\.com\//u)
		}
	})

	it("writes Markdown, not HTML or stray objects", () => {
		for (const [path, text] of files) {
			expect(text, path).not.toContain("[object Object]")
			const tag = /(?<!\\)<\/?[a-z][\w-]*(?:\s[^<>]*)?\/?>/iu.exec(prose(text))
			expect(tag?.[0], `${path} has HTML outside code`).toBeUndefined()
		}
	})

	it("copies every titled code block exactly from the file it names", () => {
		let checked = 0
		for (const [path, text] of twins()) {
			for (const { info, body } of fences(text)) {
				const file = (/source="([^"]+)"/u.exec(info) ?? /title="([^"]+)"/u.exec(info))?.[1]
				if (file === undefined) continue
				const source = readFileSync(new URL(file, root), "utf8")
				const expected = file.startsWith("www/src/examples/") ? displaySource(source) : file.startsWith("examples/backend/") ? backendSource(source) : source
				expect(body, `${path}: ${file}`).toBe(expected.replace(/\n+$/u, ""))
				checked++
			}
		}
		// every example on every component page, at least
		expect(checked).toBeGreaterThan(400)
	})

	it("shows every example of a component", () => {
		const button = files.get("/docs/components/button.md") ?? ""
		for (const name of ["demo", "sizes"]) expect(button).toContain(`title="src/${name}.ts" source="www/src/examples/button/${name}.ts"`)
		// an example says what else to install, as its page does
		expect(files.get("/docs/components/form.md")).toContain("npx shadcn@latest add https://uicontext.com/r/radio-group.json")
		expect(button).toContain("## API reference")
		expect(button).toContain("npx shadcn@latest add https://uicontext.com/r/button.json")
		// one install line, no menu of package managers or section of siblings
		expect(button).not.toContain("pnpm dlx")
		expect(button).not.toContain("## Related")
	})

	it("writes a guide's API reference as Markdown, not one character a line", () => {
		const localization = files.get("/docs/localization.md") ?? ""
		expect(localization).toContain("## API reference")
		expect(localization).toContain("### LocaleProvider (view function)")
		expect(localization).not.toMatch(/\n#\n\n#\n/u)
	})

	it("shows a block wired up, from its preview", () => {
		const billing = files.get("/blocks/billing.md") ?? ""
		expect(billing).toContain("## Usage")
		expect(billing).toContain("export const BillingPreview = ")
		expect(billing).not.toContain("export const CheckoutPreview = ")
		expect(files.get("/blocks/landing-page.md")).toContain("export const LandingPagePreview = ")
	})

	it("lists a template's pieces and structure", () => {
		const template = files.get("/blocks/issue-tracker.md") ?? ""
		for (const heading of ["## Screens", "## Pieces", "## Structure", "## Where your backend plugs in", "## Your own backend"]) expect(template).toContain(heading)
	})

	it("shows the backend example's files on its template, and points the other templates there", () => {
		const dashboard = files.get("/blocks/saas-dashboard.md") ?? ""
		for (const name of ["api", "server", "main", "client", "queries"]) expect(dashboard).toContain(`title="src/backend/${name}.ts" source="examples/backend/${name}.ts"`)
		// the end of services/Dashboard.ts, cut from its file
		expect(dashboard).toContain("export const DashboardLive = DashboardHttp.pipe(")
		expect(dashboard).not.toContain("../../src/")
		expect(files.get("/blocks/scheduling.md")).toContain("(https://uicontext.com/blocks/saas-dashboard.md)")
	})

	it("links only to pages and twins that exist", () => {
		const pages = new Set(allPaths)
		for (const [path, text] of files) {
			for (const [, url] of text.matchAll(/\]\((https?:\/\/[^)\s]+)\)/gu)) {
				if (!url!.startsWith(siteUrl)) continue
				const target = new URL(url!).pathname
				const known = target.endsWith(".md") || target.endsWith(".txt") ? files.has(target) : pages.has(target)
				expect(known, `${path} links to ${url}`).toBe(true)
			}
			for (const [, url] of text.matchAll(/^Page: (\S+)$/gmu)) expect(pageAt(new URL(url!).pathname).kind, `${path}: ${url}`).not.toBe("not-found")
		}
	})

	it("indexes every twin in llms.txt and keeps each full file readable", () => {
		const llms = files.get("/llms.txt") ?? ""
		expect(llms.startsWith("# UiContext\n")).toBe(true)
		for (const [path] of twins()) expect(llms, path).toContain(`(${siteUrl}${path})`)
		const parts = llmsPaths.filter((path) => path.startsWith("/llms-full") && files.has(path))
		expect(parts.length).toBeGreaterThan(0)
		for (const path of parts) {
			expect(new TextEncoder().encode(files.get(path)).length, path).toBeLessThanOrEqual(fullLimit)
			if (path !== "/llms-full.txt") expect(llms).toContain(`(${siteUrl}${path})`)
		}
		// split or whole, every twin is in exactly one full file
		const split = parts.length > 1
		for (const [path, text] of twins()) {
			const title = text.split("\n")[0]!
			const holders = parts.filter((part) => (split ? part !== "/llms-full.txt" : true) && files.get(part)!.includes(`${text.trimEnd()}`))
			expect(holders.length, `${path} (${title})`).toBe(1)
		}
	})
})
