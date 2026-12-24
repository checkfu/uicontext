import { HttpRouter } from "effect/http"
import { DashboardServer } from "./server.ts"

// Run it with Bun for the dashboard's API on http://localhost:3000. Bun serves a default export with a
// `fetch`; other hosts take the same handler.

const { handler } = HttpRouter.toWebHandler(DashboardServer)

export default { port: 3000, fetch: (request: Request) => handler(request) }
