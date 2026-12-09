import assert from "node:assert/strict"
import { fileURLToPath } from "node:url"
import { chromium } from "playwright"
import { preview } from "vite"

const host = "127.0.0.1"
const server = await preview({
	configFile: false,
	root: fileURLToPath(new URL("../www", import.meta.url)),
	preview: { host, port: 0 },
})
try {
	const address = server.httpServer.address()
	assert(address && typeof address === "object")
	const executablePath = process.env["CHROME_PATH"]
	const browser = await chromium.launch(executablePath ? { executablePath } : {})
	try {
		const page = await browser.newPage()
		// the composer page's example file, which the page waits for before it hydrates
		const bundle = /\/assets\/example-composer-demo-[^/]+\.js$/u
		const release = Promise.withResolvers<void>()
		await page.route(bundle, async (route) => {
			await release.promise
			await route.continue()
		})
		try {
			await Promise.all([
				page.waitForRequest(bundle, { timeout: 10_000 }),
				page.goto(`http://${host}:${address.port}/docs/components/composer`, { waitUntil: "domcontentloaded" }),
			])
			const region = page.locator("#preview")
			const input = region.locator("textarea")
			assert(await input.isVisible(), "The prerendered preview stays visible.")
			assert(await region.evaluate((node) => node.hasAttribute("inert")), "The preview must be inert while its bundle is held.")
			const box = await input.boundingBox()
			assert(box)
			await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
			await page.keyboard.type("Early typing")
			assert.equal(await input.inputValue(), "")
			assert.equal(await input.evaluate((node) => node === document.activeElement), false)

			release.resolve()
			await page.waitForFunction(() => document.querySelector("#preview")?.hasAttribute("inert") === false)
			await input.fill("Send after hydration")
			await input.press("Enter")
			await region.getByRole("list").getByText("Send after hydration").waitFor()
			await page.waitForFunction(() => document.querySelector<HTMLTextAreaElement>("#preview textarea")?.value === "")
			console.log("Verified that the prerendered preview becomes interactive after hydration.")
		} finally {
			release.resolve()
		}

		// A link to a screen inside a full preview serves the preview's own page (the host's rewrite,
		// done here by hand). Its first screen must stay hidden until the linked screen replaces it.
		const linked = await browser.newPage()
		const root = `http://${host}:${address.port}/blocks/issue-tracker/preview`
		await linked.route(`${root}/issues/MOB-11`, async (route) => route.fulfill({ response: await linked.request.fetch(root) }))
		await linked.goto(`${root}/issues/MOB-11`, { waitUntil: "domcontentloaded" })
		const firstScreen = await linked.evaluate(() => {
			const child = document.querySelector("[data-preview-at] > *")
			return child === null ? "none" : getComputedStyle(child).visibility
		})
		assert.equal(firstScreen, "hidden", "A linked screen's page must not show the preview's first screen.")
		await linked.getByText("Remember scroll position in lists").first().waitFor({ state: "visible", timeout: 30_000 })
		console.log("Verified that a link to a screen inside a preview opens that screen directly.")
	} finally {
		await browser.close()
	}
} finally {
	await server.close()
}
