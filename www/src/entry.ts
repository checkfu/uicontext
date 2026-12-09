import { Router } from "effect/ui"
import { BrowserRouter, HtmlHydrate } from "effect/ui/html"
import { Effect, Option } from "effect"
import * as AgentConfirm from "../../src/agent/AgentConfirm.ts"
import * as AgentPage from "../../src/agent/AgentPage.ts"
import { hydrationState } from "../../src/templates/shared/sample.ts"
import { allow, tasks } from "./agent.config.ts"
import { pathForGalleryHash } from "./components.ts"
import { movedPages } from "./pages.ts"
import { Site, SiteRoute, preloadRoute } from "./Site.ts"
import "./base.css"

if (import.meta.env.DEV) await import("@w3c/webmcp-polyfill/auto")

const root = document.getElementById("app")
const state = document.getElementById("state")?.textContent
if (!root || state === undefined) throw new Error("UiContext needs the server-rendered app root and state.")

// Old gallery links (`/#button`) open the item's page.
const galleryPath = location.pathname === "/" ? pathForGalleryHash(location.hash.slice(1)) : undefined
// the host redirects moved pages; the dev server serves them, so the page goes on from here
const moved = movedPages.find(([from]) => from === location.pathname.replace(/\/$/u, ""))
if (moved !== undefined) location.replace(moved[1])

// Every page is server-rendered (prerendered at build). Hydrate it with the props the server rendered
// with, `Router.props` at the same URL, so each instance adopts its server Model and nodes. Load the
// page's code-split modules first so its lazy components adopt their nodes too. A failed load
// leaves that component to show its fallback, as it would without hydration.
const props = Router.props(SiteRoute).pipe(
	Effect.tap(({ route }) => Effect.promise(() => preloadRoute(route).catch(() => undefined))),
)

// A code-split file that fails to load (an old tab after a deploy, or the dev server re-bundling)
// would leave its preview stuck. Reload once to get the current files; a second failure soon after
// shows the preview's own error instead of looping.
window.addEventListener("vite:preloadError", (event) => {
	const key = "uicontext-reloaded-at"
	const last = Number(sessionStorage.getItem(key) ?? 0)
	if (Date.now() - last < 10_000) return
	event.preventDefault()
	sessionStorage.setItem(key, String(Date.now()))
	location.reload()
})

// The landing's apps are laid out at 1200px and scaled to their window. The scale is the window's
// width over 1200, which CSS can't compute in every engine, so it's measured here and written as
// --fit into a stylesheet of its own: an inline style would be replaced when the page renders.
const fitStages = () => {
	const sheet = document.head.appendChild(document.createElement("style"))
	const fits = new Map<string, number>()
	const write = () => {
		sheet.textContent = [...fits].map(([selector, fit]) => `${selector} { --fit: ${fit}; }`).join("\n")
	}
	const sized = new ResizeObserver((entries) => {
		for (const entry of entries) {
			const selector = entry.target.matches('[data-fit="stage"]') ? '[data-fit="stage"]' : '[data-fit="card"]'
			const width = entry.contentBoxSize[0]?.inlineSize ?? entry.contentRect.width
			if (width > 0) fits.set(selector, width / 1200)
		}
		write()
	})
	const seen = new WeakSet<Element>()
	const scan = () => {
		for (const node of document.querySelectorAll("[data-fit]")) {
			if (seen.has(node)) continue
			seen.add(node)
			sized.observe(node)
		}
	}
	scan()
	new MutationObserver(scan).observe(document.body, { childList: true, subtree: true })
}
fitStages()

// A page's examples are code-split. Start loading them as soon as a person points at, focuses or
// touches a link to that page, so the page usually opens with its previews ready.
const started = new Set<string>()
const preloadLink = (event: Event) => {
	const link = (event.target as Element | null)?.closest?.("a[href]")
	if (!(link instanceof HTMLAnchorElement) || link.origin !== location.origin) return
	const path = link.pathname
	if (started.has(path)) return
	started.add(path)
	Option.map(SiteRoute.parse(path), (route) => preloadRoute(route).catch(() => started.delete(path)))
}
for (const type of ["pointerover", "focusin", "touchstart"] as const) document.addEventListener(type, preloadLink, { passive: true, capture: true })

const main = Effect.gen(function* () {
	const app = yield* HtmlHydrate.hydrateEffect(Site, props, root, JSON.parse(hydrationState(state, location.search, import.meta.env.DEV)))
	if (galleryPath !== undefined) {
		// Redirect once the home page the server rendered is live, so hydration sees the URL it rendered.
		yield* app.adopted
		const router = yield* Router.Router
		yield* router.navigate(galleryPath, { replace: true })
	}
	return yield* Effect.never
}).pipe(
	Effect.scoped,
	Effect.provide(BrowserRouter.layer({ routes: SiteRoute })),
	Effect.provide(AgentPage.layer({ allow, tasks })),
	Effect.provide(AgentConfirm.layer()),
)
Effect.runFork(main)
