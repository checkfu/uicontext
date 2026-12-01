import { Router } from "@effect/ui"
import { BrowserHost, BrowserRouter } from "@effect/ui/html"
import { Effect, Layer } from "effect"
import * as AgentConfirm from "../../src/agent/AgentConfirm.ts"
import * as AgentPage from "../../src/agent/AgentPage.ts"
import { allow } from "./agent.config.ts"
import { pathForGalleryHash } from "./components.ts"
import { Site, SiteRoute, appearanceKey } from "./Site.ts"
import "./base.css"

if (import.meta.env.DEV) await import("@w3c/webmcp-polyfill/auto")

const root = document.getElementById("app")
if (!root) throw new Error("UiContext needs an app root.")

if (location.pathname === "/") {
	const path = pathForGalleryHash(location.hash.slice(1))
	if (path !== undefined) history.replaceState(history.state, "", path)
}

const appearance = (): "light" | "dark" => {
	try {
		const preference = localStorage.getItem(appearanceKey)
		if (preference === "dark" || preference === "light") return preference
	} catch { /* Follow the system setting when storage is unavailable. */ }
	return matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"
}
const initialAppearance = appearance()
document.documentElement.dataset["appearance"] = initialAppearance
// Pages are prerendered for crawlers. The app renders its own copy, in the reader's appearance.
root.replaceChildren()
document.getElementById("state")?.remove()

const main = BrowserHost.mount(
	Site,
	Router.props(SiteRoute).pipe(Effect.map(({ route }) => ({ route, appearance: initialAppearance }))),
	root,
).pipe(
	Layer.provide(BrowserRouter.layer({ routes: SiteRoute })),
	Layer.provide(AgentPage.layer({ allow })),
	Layer.provide(AgentConfirm.layer()),
)
Effect.runFork(Layer.launch(main))
