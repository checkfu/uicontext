import stylex from "@stylexjs/unplugin"
import { playwright } from "@vitest/browser-playwright"
import { defineConfig } from "vitest/config"
import { exampleMeta } from "./www/examples.plugin.ts"
import { nativePreview } from "./www/native.plugin.ts"
import { templatePieces } from "./www/templates.plugin.ts"
import type { CDPSession } from "playwright"
import type { BrowserCommand } from "vitest/node"

const chrome = process.env["CHROME_PATH"]

/**
 * A real mouse drag: press on the element `selector` finds in the test's page, move by `dx`, `dy`
 * (in that page's CSS pixels) in a few steps, hold still for `hold` milliseconds, and let go.
 * Playwright finds the element across the test's iframe and its scale. Given `flick`, the drag is
 * a quick one that takes that many milliseconds by its events' clock, with no hold.
 */
const dragBy: BrowserCommand<[selector: string, dx: number, dy: number, hold?: number, flick?: number]> = async (context, selector, dx, dy, hold = 0, flick) => {
	const target = context.iframe.locator(selector)
	const box = await target.boundingBox()
	if (box === null) throw new Error(`Nothing to drag at ${selector}.`)
	// CSS pixels inside the test's page are this many outside it
	const scale = box.width / (await target.evaluate((element) => element.getBoundingClientRect().width))
	const x = box.x + box.width / 2
	const y = box.y + box.height / 2
	if (flick !== undefined) {
		// The events carry their own times, `flick` ms from press to release, so the page reads the
		// gesture's speed from them however slowly a busy machine delivers them.
		const session = await context.page.context().newCDPSession(context.page)
		const start = Date.now() / 1000
		const send = (type: "mouseMoved" | "mousePressed" | "mouseReleased", at: number, buttons: number, t: number) =>
			session.send("Input.dispatchMouseEvent", {
				type,
				x: x + dx * scale * at,
				y: y + dy * scale * at,
				button: "left",
				buttons,
				clickCount: 1,
				timestamp: start + t / 1000,
			})
		await send("mouseMoved", 0, 0, 0)
		await send("mousePressed", 0, 1, 0)
		for (let step = 1; step <= 8; step++) await send("mouseMoved", step / 8, 1, (flick * step) / 8)
		await send("mouseReleased", 1, 0, flick)
		await session.detach()
		return
	}
	await context.page.mouse.move(x, y)
	await context.page.mouse.down()
	await context.page.mouse.move(x + (dx * scale) / 2, y + (dy * scale) / 2, { steps: 4 })
	await context.page.mouse.move(x + dx * scale, y + dy * scale, { steps: 4 })
	if (hold > 0) await new Promise((resolve) => setTimeout(resolve, hold))
	await context.page.mouse.up()
}

/**
 * A real pointer moving from where it is to the element `selector` finds (its centre, moved by `dx`,
 * `dy` CSS pixels), in `steps` moves: many for a slow hand, one for a flick. `click` presses there.
 */
const pointTo: BrowserCommand<[selector: string, steps: number, dx?: number, dy?: number, click?: boolean]> = async (context, selector, steps, dx = 0, dy = 0, click = false) => {
	const target = context.iframe.locator(selector).first()
	const box = await target.boundingBox()
	if (box === null) throw new Error(`Nothing to point at at ${selector}.`)
	const scale = box.width / (await target.evaluate((element) => element.getBoundingClientRect().width))
	const x = box.x + box.width / 2 + dx * scale
	const y = box.y + box.height / 2 + dy * scale
	await context.page.mouse.move(x, y, { steps })
	if (click) await context.page.mouse.click(x, y)
}

/** Holds the pointer's button down, or lets it go, where the pointer is: a drag `pointTo` moves. */
const press: BrowserCommand<[down: boolean]> = async (context, down) => {
	if (down) await context.page.mouse.down()
	else await context.page.mouse.up()
}

/** Slows the test page's CPU by `rate` (1 is full speed), as a busy runner would. */
const throttled = new WeakMap<object, Promise<CDPSession>>()
const throttleCpu: BrowserCommand<[rate: number]> = async (context, rate) => {
	// one session per page: the rate lasts while it's attached, so a later call can set it back
	const session = throttled.get(context.page) ?? context.page.context().newCDPSession(context.page)
	throttled.set(context.page, session)
	await (await session).send("Emulation.setCPUThrottlingRate", { rate })
}

/** A touch screen: `(pointer: coarse)` matches while it's on (the test's page and its frames). */
const touchScreen: BrowserCommand<[on: boolean]> = async (context, on) => {
	const session = throttled.get(context.page) ?? context.page.context().newCDPSession(context.page)
	throttled.set(context.page, session)
	await (await session).send("Emulation.setTouchEmulationEnabled", { enabled: on, maxTouchPoints: on ? 5 : 1 })
}

export default defineConfig({
	// the site's own settings: without them `:dir(rtl)` is rewritten for old browsers and never matches
	plugins: [stylex.vite({ devMode: "full", useCSSLayers: true, lightningcssOptions: { targets: {} } }), exampleMeta(), templatePieces(), nativePreview()],
	test: {
		include: ["test/browser/**/*.browser.ts"],
		// browser tests share a CI runner's CPU; give each room before it counts as hung
		testTimeout: 30_000,
		// On CI, one file at a time: two cores running several app pages at once starve each other far
		// past anything a person's browser sees, and the timings tests check stop meaning anything
		fileParallelism: process.env["CI"] === undefined,
		browser: {
			enabled: true,
			headless: true,
			provider: playwright({ launchOptions: chrome ? { executablePath: chrome } : {} }),
			instances: [{ browser: "chromium" }],
			viewport: { width: 1200, height: 800 },
			commands: { dragBy, pointTo, press, throttleCpu, touchScreen },
		},
	},
})
