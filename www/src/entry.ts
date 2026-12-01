import { Router } from "@effect/ui"
import { BrowserRouter, HtmlHydrate } from "@effect/ui/html"
import { Effect } from "effect"
import * as AgentConfirm from "../../src/agent/AgentConfirm.ts"
import * as AgentPage from "../../src/agent/AgentPage.ts"
import { allow } from "./agent.config.ts"
import { pathForGalleryHash } from "./components.ts"
import { Site, SiteRoute, preloadRoute } from "./Site.ts"
import "./base.css"

if (import.meta.env.DEV) await import("@w3c/webmcp-polyfill/auto")

const root = document.getElementById("app")
const state = document.getElementById("state")?.textContent
if (!root || state === undefined) throw new Error("UiContext needs the server-rendered app root and state.")

// Old gallery links (`/#button`) open the item's page.
const galleryPath = location.pathname === "/" ? pathForGalleryHash(location.hash.slice(1)) : undefined

// Every page is server-rendered (prerendered at build). Hydrate it with the props the server rendered
// with, `Router.props` at the same URL, so each instance adopts its server Model and nodes. Load the
// page's code-split modules first so its lazy components adopt their nodes too. A failed load
// leaves that component to show its fallback, as it would without hydration.
const props = Router.props(SiteRoute).pipe(
	Effect.tap(({ route }) => Effect.promise(() => preloadRoute(route).catch(() => undefined))),
)

const main = Effect.gen(function* () {
	const app = yield* HtmlHydrate.hydrateEffect(Site, props, root, JSON.parse(state))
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
	Effect.provide(AgentPage.layer({ allow })),
	Effect.provide(AgentConfirm.layer()),
)
Effect.runFork(main)
