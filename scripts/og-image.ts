// Draws the site's social card and app icons into www/public with headless Chromium.
// Run after changing the brand: `bun scripts/og-image.ts` (set CHROME_PATH to use an installed Chrome).
import { readFile, writeFile } from "node:fs/promises"
import { chromium } from "playwright"

const font = (await readFile(new URL("../www/public/fonts/inter-latin.woff2", import.meta.url))).toString("base64")
const mono = (await readFile(new URL("../www/public/fonts/jetbrains-mono-latin.woff2", import.meta.url))).toString("base64")
const mark = (size: number, stroke: number) =>
	`<svg width="${size}" height="${size}" viewBox="0 0 32 32"><path d="M8 16V8h8M24 16v8h-8" fill="none" stroke="#171717" stroke-width="${stroke}"/></svg>`
const style = `<style>
@font-face { font-family: "Inter Variable"; src: url(data:font/woff2;base64,${font}) format("woff2"); font-weight: 100 900; }
@font-face { font-family: "JetBrains Mono Variable"; src: url(data:font/woff2;base64,${mono}) format("woff2"); font-weight: 100 800; }
* { margin: 0; box-sizing: border-box; }
body { font-family: "Inter Variable", sans-serif; color: #171717; background: #fff; }
</style>`

const card = `${style}
<main style="width:1200px;height:630px;padding:72px 80px;display:flex;flex-direction:column;justify-content:space-between;border:1px solid #e5e5e5">
	<div style="display:flex;align-items:center;gap:14px;font-size:34px;font-weight:600">${mark(44, 2.5)}UiContext</div>
	<div>
		<h1 style="font-size:76px;line-height:1.04;font-weight:600;letter-spacing:-0.035em;max-width:1040px">Components and app templates for Effect&nbsp;UI and Effect&nbsp;UI&nbsp;Native</h1>
		<p style="margin-top:28px;font-size:30px;color:#616161;max-width:900px">Web, iOS and Android, installed as source.</p>
	</div>
	<code style="align-self:flex-start;font:500 26px 'JetBrains Mono Variable',monospace;padding:16px 22px;background:#f7f7f7;border:1px solid #e5e5e5;border-radius:12px">npx shadcn add checkfu/uicontext/all</code>
</main>`
const icon = (size: number) => `${style}
<main style="width:${size}px;height:${size}px;display:grid;place-items:center;background:#fff">${mark(size * 0.8, 2.5)}</main>`

const executablePath = process.env["CHROME_PATH"]
const browser = await chromium.launch(executablePath === undefined ? {} : { executablePath })
try {
	const shoot = async (html: string, width: number, height: number, file: string) => {
		const page = await browser.newPage({ viewport: { width, height } })
		await page.setContent(html)
		await page.evaluate(() => document.fonts.ready)
		await writeFile(new URL(`../www/public/${file}`, import.meta.url), await page.screenshot({ type: "png" }))
		await page.close()
	}
	await shoot(card, 1200, 630, "og.png")
	await shoot(icon(180), 180, 180, "apple-touch-icon.png")
	await shoot(icon(192), 192, 192, "icon-192.png")
	await shoot(icon(512), 512, 512, "icon-512.png")
} finally {
	await browser.close()
}
