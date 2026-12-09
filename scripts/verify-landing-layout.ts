// Loads the built home page at a desktop and a phone width and fails when its blocks leave the page's
// column, or a tab is cut off with nothing to say there is more: the header's contents, the headline,
// the tabs, the app's window and the grid of apps all start and end on the same edges, within 1px.
//
//   bun scripts/verify-landing-layout.ts                     the built site in www/dist
//   LAYOUT_URL=http://localhost:5173 bun scripts/verify-landing-layout.ts   a running server instead
import assert from "node:assert/strict"
import { existsSync, statSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { type Browser, type BrowserContext, chromium } from "playwright"

const widths = [
	{ width: 1440, height: 900, mobile: false },
	// the tabs don't fit here: they scroll, with a fade at the edge that has more
	{ width: 1280, height: 800, mobile: false },
	{ width: 390, height: 844, mobile: true },
] as const

/** Blocks that span the column, and the headline, which starts on it. */
const spans = { header: "[data-site-header]", tabs: "[data-landing=tabs]", stage: "[data-landing=stage]", grid: "[data-landing=grid]" } as const
const starts = { headline: "[data-landing=hero] h1", actions: "[data-landing=actions]" } as const

type Edges = Record<string, { readonly left: number; readonly right: number } | null>
type Tabs = { readonly scrollable: boolean; readonly fadeStart: number; readonly fadeEnd: number; readonly clipped: ReadonlyArray<{ readonly name: string; readonly side: "start" | "end" }> }

const check = async (browser: Browser, origin: string, viewport: (typeof widths)[number]) => {
	const { mobile, ...size } = viewport
	const context = await browser.newContext({ viewport: size, isMobile: mobile, hasTouch: mobile })
	if (external === undefined) await serveDist(context)
	const failures: Array<string> = []
	try {
		const page = await context.newPage()
		await page.goto(`${origin}/`, { waitUntil: "load" })
		await page.evaluate(() => document.fonts.ready.then(() => undefined))
		await page.waitForFunction(() => document.querySelector('[data-app-island^="hero:"][inert]') === null, null, { timeout: 60_000 })
		const label = `${viewport.width}px`

		const edges: Edges = await page.evaluate((selectors) => {
			const out: Record<string, { left: number; right: number } | null> = {}
			for (const [name, selector] of Object.entries(selectors)) {
				const box = document.querySelector(selector)?.getBoundingClientRect()
				out[name] = box === undefined ? null : { left: box.left, right: box.right }
			}
			return out
		}, { ...spans, ...starts })
		const column = edges["header"]
		assert(column !== null && column !== undefined, `${label}: the header has no contents.`)
		for (const [name, box] of Object.entries(edges)) {
			if (box === null) {
				failures.push(`${label}: nothing matches the ${name}.`)
				continue
			}
			if (Math.abs(box.left - column.left) > 1) failures.push(`${label}: the ${name} starts at ${box.left.toFixed(1)}px, the column at ${column.left.toFixed(1)}px.`)
			if (name in spans && Math.abs(box.right - column.right) > 1) failures.push(`${label}: the ${name} ends at ${box.right.toFixed(1)}px, the column at ${column.right.toFixed(1)}px.`)
		}

		// every tab is in view, or the row scrolls and fades on the side where it's cut
		const tabs = async (): Promise<Tabs> =>
			page.evaluate(() => {
				const row = document.querySelector<HTMLElement>("[data-landing=tabs]")!
				const box = row.getBoundingClientRect()
				const style = getComputedStyle(row)
				const rtl = style.direction === "rtl"
				const clipped = Array.from(row.querySelectorAll<HTMLElement>('[role="tab"]')).flatMap((tab) => {
					const at = tab.getBoundingClientRect()
					const cutLeft = at.left < box.left - 0.5
					const cutRight = at.right > box.right + 0.5
					if (!cutLeft && !cutRight) return []
					const side: "start" | "end" = cutLeft !== rtl ? "start" : "end"
					return [{ name: tab.textContent ?? "", side }]
				})
				return {
					scrollable: row.scrollWidth > row.clientWidth + 0.5,
					fadeStart: parseFloat(style.getPropertyValue("--tabs-fade-start")) || 0,
					fadeEnd: parseFloat(style.getPropertyValue("--tabs-fade-end")) || 0,
					clipped,
				}
			})
		const affordance = (state: Tabs, when: string) => {
			for (const { name, side } of state.clipped) {
				const fade = side === "start" ? state.fadeStart : state.fadeEnd
				if (!state.scrollable || fade <= 0) failures.push(`${label}, ${when}: the ${name} tab is cut off at the ${side} with no fade or scroll to say so.`)
			}
			if (state.clipped.length === 0 && (state.fadeStart > 0 || state.fadeEnd > 0)) failures.push(`${label}, ${when}: the tabs all fit, yet the row fades an edge.`)
		}
		affordance(await tabs(), "on load")

		// the keys keep the selected tab in full view
		await page.locator('[data-landing=tabs] [aria-selected="true"]').focus()
		await page.keyboard.press("End")
		await page.waitForTimeout(300)
		const last = await page.evaluate(() => {
			const row = document.querySelector("[data-landing=tabs]")!.getBoundingClientRect()
			const tab = document.querySelector('[data-landing=tabs] [aria-selected="true"]')!.getBoundingClientRect()
			return tab.left >= row.left - 0.5 && tab.right <= row.right + 0.5
		})
		if (!last) failures.push(`${label}: End selected the last tab but left it out of view.`)
		affordance(await tabs(), "after End")
		await page.keyboard.press("Home")
		await page.waitForTimeout(300)
		affordance(await tabs(), "after Home")
	} finally {
		await context.close()
	}
	return failures
}

const external = process.env["LAYOUT_URL"]
const origin = external ?? "http://localhost:4173"
const dist = fileURLToPath(new URL("../www/dist", import.meta.url))

/**
 * The browser reads the built site straight from www/dist, as the host serves it: `/x` from x.html,
 * x/index.html or x. No local server: Bun's node:http one crashed here with "write after end" when
 * a page closed with requests still in flight.
 */
const serveDist = (context: BrowserContext) =>
	context.route((url) => url.origin === origin, (route) => {
		const file = join(dist, decodeURIComponent(new URL(route.request().url()).pathname))
		const found = [`${file}.html`, join(file, "index.html"), file].find((candidate) => candidate.startsWith(dist) && existsSync(candidate) && statSync(candidate).isFile())
		return found === undefined ? route.fulfill({ status: 404 }) : route.fulfill({ path: found })
	})

assert(external !== undefined || existsSync(dist), "Build the site first: bun run build.")
const failures: Array<string> = []
const executablePath = process.env["CHROME_PATH"]
const browser = await chromium.launch(executablePath ? { executablePath } : {})
try {
	for (const viewport of widths) {
		const found = await check(browser, origin, viewport)
		console.log(`${found.length === 0 ? "ok  " : "FAIL"} home page at ${viewport.width}px`)
		failures.push(...found)
	}
} finally {
	await browser.close()
}
assert.equal(failures.length, 0, `The home page left its column:\n${failures.join("\n")}`)
console.log("Verified that the home page's blocks share the header's edges and no tab is cut off unannounced.")
