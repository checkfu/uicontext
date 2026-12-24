// Loads key pages of the built site on a slow connection with the cache off, at a phone width and a
// desktop width, and fails when anything moves that the reader didn't move: cumulative layout shift
// of 0.05 or more on load, after switching to Code, toggling the theme, or following links.
//
//   bun scripts/verify-layout-shift.ts                    the built site in www/dist
//   LAYOUT_URL=http://localhost:5173 bun scripts/verify-layout-shift.ts   a running server instead
//   bun scripts/verify-layout-shift.ts table themes       only the checks whose name contains one of these
//   SHARD=2/3 bun scripts/verify-layout-shift.ts          every third page and width from the second, as CI splits it
import assert from "node:assert/strict"
import { fileURLToPath } from "node:url"
import { type Browser, chromium, type Page } from "playwright"
import { preview } from "vite"
import { shard } from "./check-pages.ts"

const limit = 0.05
const filters = process.argv.slice(2)
const widths = { phone: { width: 390, height: 844, mobile: true }, desktop: { width: 1440, height: 900, mobile: false } } as const
type Width = keyof typeof widths

type Shift = { readonly t: number; readonly value: number; readonly input: boolean; readonly phase: string; readonly sources: ReadonlyArray<string> }
type Check = {
	readonly name: string
	readonly path: string
	/** what the reader does once the page has settled; its shifts are scored apart from the load's */
	readonly act?: (page: Page, width: Width) => Promise<void>
	/** count shifts right after the reader's input too: nothing the act does should move anything */
	readonly still?: boolean
}

// Each page loads once per width; what the reader does there is scored apart from the load.
const checks: ReadonlyArray<Check> = [
	{ name: "landing", path: "/" },
	{
		name: "components index, then following links",
		path: "/docs/components",
		act: async (page, width) => {
			// the phone keeps these links in the menu sheet
			if (width === "phone") return
			for (const href of ["/docs/components/data-grid", "/blocks", "/blocks/issue-tracker"]) {
				await page.locator(`a[href="${href}"]:visible`).first().click()
				await page.waitForURL(`**${href}`)
				await settle(page)
			}
		},
	},
	{
		name: "button, then its Code tab",
		path: "/docs/components/button",
		act: async (page) => {
			const tab = page.getByRole("tab", { name: "Code" }).first()
			await tab.scrollIntoViewIfNeeded()
			const before = await tab.boundingBox()
			await tab.click()
			await page.waitForTimeout(1500)
			const after = await tab.boundingBox()
			assert(before !== null && after !== null)
			// the code is a different height from the preview, which the reader asked for; the tab itself stays put
			assert(Math.abs(before.y - after.y) < 1 && Math.abs(before.x - after.x) < 1, `The Code tab moved from ${before.x},${before.y} to ${after.x},${after.y} when clicked.`)
			await page.getByRole("tab", { name: "Preview" }).first().click()
		},
	},
	{
		name: "code-input, then a mistake typed into it",
		path: "/docs/components/code-input",
		still: true,
		act: async (page) => {
			const field = page.locator("#deploy-config").first()
			await field.click()
			await field.press("x")
			await page.getByText(/^Line \d+: /u).first().waitFor()
		},
	},
	{
		name: "table, then the theme toggle",
		path: "/docs/components/data-grid",
		still: true,
		act: async (page) => {
			await page.locator("[data-appearance-toggle]").click()
			await page.waitForTimeout(800)
			await page.locator("[data-appearance-toggle]").click()
		},
	},
	{ name: "issue tracker template", path: "/blocks/issue-tracker/preview" },
	{ name: "themes", path: "/themes" },
]

/** Records every layout shift from the first paint, before the page's own scripts run. */
const observe = () => {
	const w = window as unknown as { __shifts: Array<unknown>; __phase: string }
	w.__shifts = []
	w.__phase = "load"
	const describe = (node: Node | null) => {
		const el = node instanceof Element ? node : node?.parentElement
		if (el === null || el === undefined) return "(removed)"
		const name = (e: Element) => e.tagName.toLowerCase() + (e.id ? `#${e.id}` : "") + (typeof e.className === "string" && e.className.trim() ? `.${e.className.trim().split(/\s+/u).slice(0, 2).join(".")}` : "")
		return [el.parentElement, el].filter((e): e is Element => e !== null).map(name).join(" > ")
	}
	new PerformanceObserver((list) => {
		for (const entry of list.getEntries() as Array<PerformanceEntry & { value: number; hadRecentInput: boolean; sources?: Array<{ node: Node | null; previousRect: DOMRectReadOnly; currentRect: DOMRectReadOnly }> }>) {
			w.__shifts.push({
				t: Math.round(entry.startTime),
				value: entry.value,
				input: entry.hadRecentInput,
				phase: w.__phase,
				sources: (entry.sources ?? []).slice(0, 3).map((s) =>
					`${describe(s.node)} (${Math.round(s.previousRect.x)},${Math.round(s.previousRect.y)} ${Math.round(s.previousRect.width)}×${Math.round(s.previousRect.height)} → ${Math.round(s.currentRect.x)},${Math.round(s.currentRect.y)} ${Math.round(s.currentRect.width)}×${Math.round(s.currentRect.height)})`),
			})
		}
	}).observe({ type: "layout-shift", buffered: true })
}

/** The largest session window: shifts under a second apart, at most five seconds long, as browsers score it. */
const score = (shifts: ReadonlyArray<Shift>) => {
	let best = 0
	let sum = 0
	let start = -Infinity
	let last = -Infinity
	for (const s of shifts) {
		if (s.t - last > 1000 || s.t - start > 5000) {
			sum = 0
			start = s.t
		}
		sum += s.value
		last = s.t
		best = Math.max(best, sum)
	}
	return best
}

/** Waits for hydration, every preview on the page, and the fonts. */
const settle = async (page: Page) => {
	await page.waitForFunction(() => document.querySelector("#preview[inert], [data-doc-example][inert], .starter-viewport[inert], .block-example[inert]") === null, null, { timeout: 60_000 })
	await page.waitForFunction(() => document.querySelector("[data-preview-wait]") === null, null, { timeout: 60_000 })
	await page.evaluate(() => document.fonts.ready.then(() => undefined))
	await page.waitForTimeout(500)
}

const measure = async (browser: Browser, origin: string, check: Check, width: Width) => {
	const { mobile, ...viewport } = widths[width]
	const context = await browser.newContext({ viewport, isMobile: mobile, hasTouch: mobile, reducedMotion: "no-preference" })
	try {
		const page = await context.newPage()
		await page.addInitScript(observe)
		const session = await context.newCDPSession(page)
		await session.send("Network.enable")
		await session.send("Network.setCacheDisabled", { cacheDisabled: true })
		// DevTools' Slow 4G: fonts, styles and code-split previews arrive well after the first paint
		await session.send("Network.emulateNetworkConditions", { offline: false, latency: 562.5, downloadThroughput: (1.6 * 1024 * 1024 * 0.9) / 8, uploadThroughput: (750 * 1024 * 0.9) / 8 })
		await page.goto(`${origin}${check.path}`, { waitUntil: "load", timeout: 120_000 })
		await settle(page)
		if (check.act !== undefined) {
			await page.evaluate(() => { (window as unknown as { __phase: string }).__phase = "act" })
			await check.act(page, width)
			await page.waitForTimeout(1500)
		}
		const shifts = await page.evaluate(() => (window as unknown as { __shifts: Array<Shift> }).__shifts)
		const counted = (phase: string) => shifts.filter((s) => s.phase === phase && (check.still === true || !s.input))
		return { load: score(counted("load")), act: score(counted("act")), shifts }
	} finally {
		await context.close()
	}
}

const external = process.env["LAYOUT_URL"]
const server = external === undefined
	? await preview({ configFile: false, root: fileURLToPath(new URL("../www", import.meta.url)), preview: { host: "127.0.0.1", port: 0 } })
	: undefined
const origin = external ?? (() => {
	const address = server!.httpServer.address()
	assert(address && typeof address === "object")
	return `http://127.0.0.1:${address.port}`
})()

const failures: Array<string> = []
try {
	const executablePath = process.env["CHROME_PATH"]
	const browser = await chromium.launch(executablePath ? { executablePath } : {})
	try {
		const runs = shard(checks
			.filter((c) => filters.length === 0 || filters.some((f) => c.name.includes(f) || c.path.includes(f)))
			.flatMap((check) => (Object.keys(widths) as Array<Width>).map((width) => ({ check, width }))))
		for (const { check, width } of runs) {
			const label = `${check.name} (${width})`
			try {
				const { load, act, shifts } = await measure(browser, origin, check, width)
				const worst = Math.max(load, act)
				console.log(`${worst < limit ? "ok  " : "FAIL"} ${label}: load ${load.toFixed(4)}${check.act === undefined ? "" : `, after ${act.toFixed(4)}`}`)
				if (worst >= limit) {
					failures.push(`${label} shifted by ${worst.toFixed(4)}:\n${shifts.filter((s) => s.value >= 0.001).map((s) => `  ${s.t}ms ${s.phase} ${s.value.toFixed(4)}${s.input ? " (after input)" : ""}\n${s.sources.map((x) => `    ${x}`).join("\n")}`).join("\n")}`)
				}
			} catch (error) {
				failures.push(`${label}: ${error instanceof Error ? error.message.split("\n")[0] : String(error)}`)
				console.log(`FAIL ${label}`)
			}
		}
	} finally {
		await browser.close()
	}
} finally {
	await server?.close()
}
assert.equal(failures.length, 0, `Layout shift of ${limit} or more:\n${failures.join("\n")}`)
console.log(`Verified that nothing moved by ${limit} or more on load or after interaction.`)
