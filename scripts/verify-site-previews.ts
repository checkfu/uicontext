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
		const bundle = /\/assets\/Conversation-[^/]+\.js$/u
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
			const toggle = region.locator('input[type="checkbox"]')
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
			await toggle.check()
			await input.fill("Send after hydration")
			await input.press("Enter")
			await region.getByRole("alert").waitFor()
			assert.equal(await input.inputValue(), "Send after hydration")
			console.log("Verified that the prerendered preview becomes interactive after hydration.")
		} finally {
			release.resolve()
		}
	} finally {
		await browser.close()
	}
} finally {
	await server.close()
}
