import { createApp } from "../../app/createApp.ts"
import { applyKeptLayout } from "../../AppShell.ts"
import { allow, tasks } from "./agent.ts"
import { DashboardApp } from "./App.ts"
import { DashboardRoute } from "./routes.ts"

// The browser entry: the app on the browser's Router, with the agent tools, the confirmation dialog
// for consequential agent steps, and a notice while offline. Load it from your page
// (`<script type="module" src="/src/…/dashboard/main.ts">`) and give `#app` a height, such as
// `#app { height: 100dvh }`. The frame's widths and sidebar are put back before it first paints; a
// page rendered on the server does the same with `layoutScript("saas-dashboard")` in its <head>.
//
// Sign-in is off. Once your backend serves the session routes (`/api/auth/*`), add `auth: true`:
// people sign in first.

export const app = createApp({
	name: "Tallyhawk",
	routes: DashboardRoute,
	title: (title) => `${title} · Tallyhawk`,
	// one instance for every route: the app holds the route, the open tabs and the picked account itself
	page: (h, context) => DashboardApp(h, { key: "app", props: { route: context.route } }),
	agent: { allow, tasks },
	// the app draws its own Toaster
	toaster: false,
})

applyKeptLayout("saas-dashboard")
app.run()
