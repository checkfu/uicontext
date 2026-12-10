import { spawn } from "node:child_process"
import { mkdir, writeFile } from "node:fs/promises"
import { fileURLToPath } from "node:url"
import { type Browser, chromium, type Page } from "playwright"
import { sampleNow } from "../src/templates/shared/clock.ts"
import { blocks } from "./blocks.ts"
import { starters } from "./starters.ts"

// Screenshots every template and block for the catalog and the landing page, in light and dark:
// `bun run previews` for all of them, `bun run previews email sign-in` for some.

// the size the catalog and landing page show them at
const previewSize = { width: 864, height: 486 } as const
const appearances = ["light", "dark"] as const
// wide enough for the site to show a block at the full width of a preview
const viewport = { width: 1120, height: 850 }
const previewFile = (slug: string, appearance: string) => `${slug}-${appearance}.webp`

const output = fileURLToPath(new URL("../www/public/previews/", import.meta.url))
const root = fileURLToPath(new URL("../www", import.meta.url))
const host = "127.0.0.1"
const port = Number(process.env["PORT"] ?? 5338)

const known = [...Object.keys(starters), ...Object.keys(blocks)]
const asked = process.argv.slice(2)
const unknown = asked.filter((slug) => !known.includes(slug))
if (unknown.length > 0) throw new Error(`No template or block is named ${unknown.join(", ")}. Try one of: ${known.join(", ")}`)
const slugs = asked.length > 0 ? asked : known

// The server renders each preview and sends its state, which the page keeps as it hydrates, so the
// server's clock shows too. The dev server runs with its clock stopped at the sample's moment and
// in UTC; a build would carry the moment it was built. Vite runs in Node, as `bun run dev` runs it.
const stoppedClock = `const at = Date.parse(${JSON.stringify(sampleNow)}); const Real = Date;
globalThis.Date = class extends Real { constructor(...args) { super(...(args.length === 0 ? [at] : args)) } static now() { return at } }`

const startServer = async () => {
	const vite = fileURLToPath(new URL("../node_modules/vite/bin/vite.js", import.meta.url))
	const child = spawn("node", ["--import", `data:text/javascript,${encodeURIComponent(stoppedClock)}`, vite, root, "--host", host, "--port", String(port), "--strictPort"], {
		stdio: ["ignore", "ignore", "inherit"],
		env: { ...process.env, TZ: "UTC", LANG: "en_US.UTF-8" },
	})
	const url = `http://${host}:${port}/`
	for (let tries = 0; ; tries++) {
		if (child.exitCode !== null) throw new Error(`The site server stopped. Is port ${port} free?`)
		if (await fetch(url).then((response) => response.ok, () => false)) break
		if (tries > 120) throw new Error("The site server didn’t start within a minute.")
		await new Promise((resolve) => setTimeout(resolve, 500))
	}
	return { close: () => { child.kill() } }
}

// Every capture runs at the same clock, zone and locale, so times and dates read the same each run.
const open = async (browser: Browser, appearance: (typeof appearances)[number]) => {
	const context = await browser.newContext({
		viewport,
		deviceScaleFactor: 1,
		colorScheme: appearance,
		reducedMotion: "reduce",
		locale: "en-US",
		timezoneId: "UTC",
	})
	await context.clock.setFixedTime(sampleNow)
	const page = await context.newPage()
	return { page, close: () => context.close() }
}

const still = `*, *::before, *::after { caret-color: transparent !important; transition: none !important; scroll-behavior: auto !important; scrollbar-width: none !important; }`

// Ready means: fonts loaded, the network quiet, the preview hydrated, and no loader or skeleton left.
const ready = (page: Page, selector: string) => page.waitForFunction((selector) => {
	const demo = document.querySelector(selector)
	if (demo === null || demo.closest("[inert]") !== null) return false
	if (demo.querySelector("[data-preview-wait], [aria-busy='true']") !== null) return false
	return document.fonts.status === "loaded"
}, selector, { timeout: 30_000 })

// What to do before the picture. A header is mostly empty page until its menu opens: show the menus.
const opened: Readonly<Record<string, (page: Page) => Promise<void>>> = {
	header: (page) => page.locator(".block-demo").getByRole("button", { name: "Product" }).click(),
	// the resend link waits out a 30-second countdown: wait for it, so every run shows the same
	"verify-email": (page) => page.locator(".block-demo").getByRole("button", { name: "Send a new code" }).waitFor({ timeout: 45_000 }),
}

const capture = async (page: Page, slug: string) => {
	const template = slug in starters
	// a template is a whole app that fills its viewport; a block is a screen at its own height
	const selector = template ? ".starter-viewport" : ".block-demo"
	await page.setViewportSize(viewport)
	await page.goto(`http://${host}:${port}/blocks/${slug}/preview`, { waitUntil: "networkidle", timeout: 120_000 })
	await page.addStyleTag({ content: still })
	const failed = page.locator("[data-preview-wait]").filter({ hasText: "Couldn’t load" })
	await ready(page, selector)
	if (await failed.count() > 0) throw new Error(`The ${slug} preview failed to load.`)
	const demo = page.locator(selector).first()
	await demo.evaluate((element, size) => {
		const style = (element as HTMLElement).style
		style.width = `${size.width}px`
		style[size.template ? "height" : "minHeight"] = `${size.height}px`
	}, { ...previewSize, template })
	await page.waitForLoadState("networkidle")
	await ready(page, selector)
	await opened[slug]?.(page)
	const box = await demo.boundingBox()
	if (box === null) throw new Error(`The ${slug} preview is hidden.`)
	const shot = () => page.screenshot({ clip: { x: box.x, y: box.y, ...previewSize }, animations: "disabled", caret: "hide" })
	// sample data arrives after a short delay: wait until two shots in a row match
	let last = await shot()
	for (let tries = 0; tries < 20; tries++) {
		await page.waitForTimeout(250)
		const next = await shot()
		if (next.equals(last)) break
		last = next
	}
	return last
}

// Chrome's own WebP encoder, so no image library is needed: the same pixels give the same bytes.
const toWebp = (page: Page, png: Buffer) => page.evaluate(async (data) => {
	const image = new Image()
	image.src = `data:image/png;base64,${data}`
	await image.decode()
	const canvas = document.createElement("canvas")
	canvas.width = image.width
	canvas.height = image.height
	canvas.getContext("2d")!.drawImage(image, 0, 0)
	return canvas.toDataURL("image/webp", 0.86).split(",")[1]!
}, png.toString("base64")).then((base64) => Buffer.from(base64, "base64"))

if (import.meta.main) {
	const server = await startServer()
	try {
		const chrome = process.env["CHROME_PATH"]
		// software rendering with plain antialiasing draws the same pixels every run
		const args = ["--disable-gpu", "--disable-lcd-text", "--font-render-hinting=none", "--force-color-profile=srgb", "--disable-partial-raster"]
		const browser = await chromium.launch({ args, ...(chrome ? { executablePath: chrome } : { channel: "chrome" }) })
		try {
			await mkdir(output, { recursive: true })
			const failures: Array<string> = []
			for (const appearance of appearances) {
				for (const slug of slugs) {
					// a fresh window for each, and a second try: a busy machine can miss a timeout once
					const shoot = async () => {
						const { page, close } = await open(browser, appearance)
						try {
							return await toWebp(page, await capture(page, slug))
						} finally {
							await close()
						}
					}
					try {
						await writeFile(`${output}${previewFile(slug, appearance)}`, await shoot().catch(shoot))
						console.log(`${slug} ${appearance}`)
					} catch (error) {
						failures.push(`${slug} ${appearance}: ${error instanceof Error ? error.message.split("\n")[0] : String(error)}`)
					}
				}
			}
			if (failures.length > 0) throw new Error(`Some previews failed:\n${failures.join("\n")}`)
		} finally {
			await browser.close()
		}
	} finally {
		await server.close()
	}
}
