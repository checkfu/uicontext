// The server entry `HtmlServerVite` builds: `vite build` renders every page in `prerender` to static
// HTML with the same `Site` the browser hydrates, so crawlers and link previews read each page's
// content, title and description. Unknown paths prerender to `404.html`.
import { layerHttp } from "@effect/ui/html/HtmlServerHttp"
import { Layer } from "effect"
import { document } from "virtual:@effect/ui/document"
import * as AgentConfirm from "../../src/agent/AgentConfirm.ts"
import * as AgentPage from "../../src/agent/AgentPage.ts"
import { allow } from "./agent.config.ts"
import { allPaths } from "./pages.ts"
import { Site, SiteRoute } from "./Site.ts"

export default layerHttp(Site, { routes: SiteRoute, document, budget: "5 seconds" }).pipe(
	Layer.provide(AgentPage.layer({ allow })),
	Layer.provide(AgentConfirm.layer()),
)

export const prerender = [...allPaths, "/404"]
