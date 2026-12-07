import { createApp } from "../../app/createApp.ts"
import { accountOf } from "../shared/account.ts"
import { allow, tasks } from "./agent.ts"
import { SchedulingApp } from "./App.ts"
import { SchedulingRoute } from "./routes.ts"

// The browser entry: the app on the browser's Router, with the agent tools, the confirmation dialog
// for consequential agent steps, and a notice while offline. Load it from your page
// (`<script type="module" src="/src/…/scheduling/main.ts">`) and give `#app` a height, such as
// `#app { height: 100dvh }`.
//
// Sign-in is off. Once your backend serves the session routes (`/api/auth/*`), add `auth: true`:
// people sign in first. Keep `/book/...` and `/bookings/...`
// public on your server: visitors open them from a link.

export const app = createApp({
	name: "Cadence",
	routes: SchedulingRoute,
	title: (title) => `${title} · Cadence`,
	// one instance for every route: the app holds the route itself
	page: (h, context) => SchedulingApp(h, { key: "app", props: { route: context.route, account: accountOf(context) } }),
	agent: { allow, tasks },
	// the app draws its own Toaster, with Undo on its toasts
	toaster: false,
})

app.run()
