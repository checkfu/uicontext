// Loads every component page and every block and template preview of the built site, in light and
// dark, and fails on any serious or critical accessibility problem axe finds: names, roles, labels,
// contrast, ARIA and duplicate ids. One browser, several pages at once.
//
//   bun scripts/verify-a11y.ts                 the built site in www/dist
//   A11Y_URL=http://localhost:5173 bun scripts/verify-a11y.ts   a running server instead
//   bun scripts/verify-a11y.ts menu dialog     only the pages whose path contains one of these
//   SHARD=2/3 bun scripts/verify-a11y.ts       every third page from the second, as CI splits it
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { fileURLToPath } from "node:url"
import { chromium, type Page } from "playwright"
import { preview } from "vite"
import { allPaths } from "../www/src/pages.ts"
import { a11yPages, shard } from "./check-pages.ts"

const require = createRequire(import.meta.url)
const axeSource = readFileSync(require.resolve("axe-core/axe.min.js"), "utf8")

const filters = process.argv.slice(2)
const paths = shard(a11yPages(allPaths)
	.filter((path) => filters.length === 0 || filters.some((f) => path.includes(f))))
const schemes = ["light", "dark"] as const
const lanes = Number(process.env["A11Y_LANES"] ?? 6)

type Finding = { readonly rule: string; readonly impact: string; readonly help: string; readonly where: string; readonly targets: ReadonlyArray<string> }

const external = process.env["A11Y_URL"]
const server = external === undefined
	? await preview({ configFile: false, root: fileURLToPath(new URL("../www", import.meta.url)), preview: { host: "127.0.0.1", port: 0 } })
	: undefined
const origin = external ?? (() => {
	const address = server!.httpServer.address()
	assert(address && typeof address === "object")
	return `http://127.0.0.1:${address.port}`
})()

/** Waits until the page has hydrated and every preview on it has loaded. */
const settle = async (page: Page) => {
	// hydration lifts `inert` from the prerendered previews
	await page.waitForFunction(() => document.querySelector("#preview[inert], [data-doc-example][inert], .starter-viewport[inert], .block-example[inert]") === null, null, { timeout: 20_000 })
	await page.waitForFunction(() => document.querySelector("[data-preview-wait]") === null, null, { timeout: 20_000 })
	// entrance motion ends before colors are measured
	await page.waitForTimeout(400)
}

const audit = async (page: Page, path: string, scheme: string): Promise<Array<Finding>> => {
	await page.emulateMedia({ colorScheme: scheme as "light" | "dark", reducedMotion: "reduce" })
	await page.goto(`${origin}${path}`, { waitUntil: "load", timeout: 60_000 })
	await settle(page)
	await page.addScriptTag({ content: axeSource })
	const results = await page.evaluate(async () => {
		// @ts-expect-error axe is the script just added
		const axe = window.axe
		const run = await axe.run(document, {
			runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"] },
			resultTypes: ["violations"],
		})
		type Check = { readonly data?: { contrastRatio?: number; expectedContrastRatio?: string; fgColor?: string; bgColor?: string } }
		type Violation = { id: string; impact: string | null; help: string; tags: Array<string>; nodes: Array<{ html: string; target: Array<string>; any: Array<Check> }> }
		// a target small on purpose says why, as the touch check asks (a phone drawn smaller than life)
		const small = (n: Violation["nodes"][number]) => typeof n.target[0] === "string" && document.querySelector(n.target[0])?.closest("[data-small-target]") != null
		const violations = (run.violations as Array<Violation>)
			.map((v) => (v.id === "target-size" ? { ...v, nodes: v.nodes.filter((n) => !small(n)) } : v))
			.filter((v) => v.nodes.length > 0)
		// experimental rules stay off, as in axe's own defaults: most of what they report is fine
		return violations.filter((v) => !v.tags.includes("experimental")).map((v) => ({
			rule: v.id,
			impact: v.impact ?? "minor",
			help: v.help,
			// the element's opening tag says where it is; contrast adds what it measured
			targets: v.nodes.slice(0, 3).map((n) => {
				const tag = n.html.replace(/\s+/gu, " ").slice(0, 160)
				const data = n.any[0]?.data
				return data?.contrastRatio === undefined ? tag : `${tag} [${data.fgColor} on ${data.bgColor}: ${data.contrastRatio}, needs ${data.expectedContrastRatio}]`
			}),
		}))
	})
	return results
		.filter((r: { impact: string }) => r.impact === "serious" || r.impact === "critical")
		.map((r: Omit<Finding, "where">) => ({ ...r, where: `${path} (${scheme})` }))
}

const started = performance.now()
const browser = await chromium.launch(process.env["CHROME_PATH"] ? { executablePath: process.env["CHROME_PATH"] } : {})
const findings: Array<Finding> = []
const failures: Array<string> = []
try {
	const context = await browser.newContext({ viewport: { width: 1280, height: 900 } })
	const queue = schemes.flatMap((scheme) => paths.map((path) => ({ path, scheme })))
	const total = queue.length
	let done = 0
	await Promise.all(Array.from({ length: lanes }, async () => {
		const page = await context.newPage()
		for (let next = queue.shift(); next !== undefined; next = queue.shift()) {
			try {
				findings.push(...await audit(page, next.path, next.scheme))
				if (++done % 50 === 0) console.log(`Checked ${done} of ${total}…`)
			} catch (error) {
				failures.push(`${next.path} (${next.scheme}): ${String(error).split("\n")[0]}`)
			}
		}
		await page.close()
	}))
} finally {
	await browser.close()
	await server?.close()
}

const seconds = ((performance.now() - started) / 1000).toFixed(0)
if (findings.length === 0 && failures.length === 0) {
	console.log(`No serious or critical accessibility problems on ${paths.length} pages, light and dark (${seconds}s).`)
	process.exit(0)
}
const byRule = Map.groupBy(findings, (f) => f.rule)
for (const [rule, list] of byRule) {
	console.error(`\n${rule} (${list[0]!.impact}): ${list[0]!.help}, on ${list.length} page${list.length === 1 ? "" : "s"}`)
	for (const f of list.slice(0, process.env["A11Y_ALL"] ? 1000 : 12)) console.error(`  ${f.where}:\n    ${f.targets.join("\n    ")}`)
	if (list.length > 12 && !process.env["A11Y_ALL"]) console.error(`  …and ${list.length - 12} more`)
}
for (const failure of failures) console.error(`Couldn't check ${failure}`)
console.error(`\n${findings.length} problems, ${failures.length} pages unchecked (${seconds}s).`)
process.exit(1)
