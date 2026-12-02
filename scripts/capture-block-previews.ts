import { mkdir, writeFile } from "node:fs/promises"
import { chromium } from "playwright"
import { preview } from "vite"
import { blocks } from "./blocks.ts"
import { starters } from "./starters.ts"

// Run after bun run build to refresh the screenshots used by the Blocks catalog.
const output = "www/public/previews"
const width = 864
const height = 486
const server = await preview({ configFile: false, root: "www", preview: { host: "127.0.0.1", port: 0 } })

try {
	const address = server.httpServer.address()
	if (address === null || typeof address === "string") throw new Error("The preview needs a local port.")
	const chrome = process.env["CHROME_PATH"]
	const browser = await chromium.launch(chrome ? { executablePath: chrome } : {})
	try {
		await mkdir(output, { recursive: true })
		for (const appearance of ["light", "dark"] as const) {
			const page = await browser.newPage({ viewport: { width: 1120, height: 850 }, colorScheme: appearance })
			for (const slug of [...Object.keys(starters), ...Object.keys(blocks)]) {
				await page.goto(`http://127.0.0.1:${address.port}/blocks/${slug}/preview`)
				const template = slug in starters
				// a template is a whole app that fills its viewport; a block is a screen at its own height
				const demo = template ? page.locator(".starter-viewport").first() : page.locator(".block-demo > :not(.preview-wait)").first()
				// a template is ready once its app has replaced the loading placeholder
				await (template ? page.locator(".starter-viewport > :not(.preview-wait)").first() : demo).waitFor()
				if (template) await page.waitForTimeout(600)
				await demo.evaluate((element, size) => {
					element.style.width = `${size.width}px`
					element.style[size.template ? "height" : "minHeight"] = `${size.height}px`
				}, { width, height, template })
				// let the app's sample data arrive
				if (template) await page.waitForTimeout(900)
				await page.evaluate(() => document.fonts.ready)
				const box = await demo.boundingBox()
				if (box === null) throw new Error(`The ${slug} preview is hidden.`)
				const png = await page.screenshot({ clip: { x: box.x, y: box.y, width, height }, animations: "disabled" })
				const webp = await page.evaluate(async (data) => {
					const image = new Image()
					image.src = `data:image/png;base64,${data}`
					await image.decode()
					const canvas = document.createElement("canvas")
					canvas.width = image.width
					canvas.height = image.height
					canvas.getContext("2d")!.drawImage(image, 0, 0)
					return canvas.toDataURL("image/webp", 0.9).split(",")[1]!
				}, png.toString("base64"))
				await writeFile(`${output}/${slug}-${appearance}.webp`, Buffer.from(webp, "base64"))
			}
			await page.close()
		}
	} finally {
		await browser.close()
	}
} finally {
	await server.close()
}
