// The function probe.swift runs in the page: waits for the page's apps to come to life, then reports
// what a reader would see. verify.ts decides what fails.
async () => {
	const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
	const until = async (ready, ms) => {
		const end = Date.now() + ms
		while (!ready() && Date.now() < end) await sleep(100)
		return ready()
	}

	// the server draws apps inert; each loses `inert` once its code has adopted the server's nodes
	const pending = () => document.querySelector('[data-app-island^="hero:"][inert], .starter-viewport[inert], .block-demo[inert], #preview[inert], [data-preview-wait]')
	await document.fonts.ready
	const hydrated = await until(() => pending() === null, 20_000)
	// let late chunks load and throw
	await sleep(1_000)

	const box = (node) => {
		const r = node.getBoundingClientRect()
		return { x: Math.round(r.left), y: Math.round(r.top), width: Math.round(r.width), height: Math.round(r.height) }
	}
	const label = (node) => node.getAttribute("data-app-island") ?? node.className.toString().split(" ")[0] ?? node.tagName.toLowerCase()

	// each live app and the window it is drawn in; a card showing a still of its app isn't live
	const windows = [...document.querySelectorAll(".stage-window, .app-card-window, .starter-viewport")]
	const measure = () => windows.flatMap((frame) => {
		const app = frame.querySelector("[data-app-island]") ?? frame.firstElementChild
		if (app === null || frame.querySelector("[data-app-still]") !== null) return []
		const view = frame.getBoundingClientRect()
		// some text of the app shows inside its window
		const texts = [...app.querySelectorAll("h1, h2, h3, p, span, a, button, li, td")].filter((node) => {
			if (!/\S/.test(node.textContent ?? "")) return false
			const r = node.getBoundingClientRect()
			return r.width > 0 && r.height > 0 && r.right > view.left && r.left < view.right && r.bottom > view.top && r.top < view.bottom
		})
		return [{ name: label(app), window: box(frame), app: box(app), textInWindow: texts.length }]
	})

	// an app may draw its content a moment after it comes to life
	await until(() => measure().every(({ textInWindow }) => textInWindow > 0), 10_000)
	const islands = measure()

	// text that must be on the first screen: the page's heading, or a preview's way back
	const inApp = ".stage-window, .app-card-window, .starter-viewport, .block-demo, [data-app-island]"
	const anchors = [...document.querySelectorAll("main h1, .block-back")].filter((node) => node.getClientRects().length > 0 && node.closest(inApp) === null).slice(0, 2).map((node) => ({ text: (node.textContent ?? "").trim().slice(0, 60), ...box(node) }))

	return {
		hydrated,
		viewport: { width: innerWidth, height: innerHeight },
		scrollWidth: document.documentElement.scrollWidth,
		scheme: matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light",
		islands,
		anchors,
	}
}
