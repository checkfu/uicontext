import { createApp } from "../../app/createApp.ts"
import { allow, tasks } from "./agent.ts"
import { ShopApp } from "./App.ts"
import { ShopRoute } from "./routes.ts"

// The browser entry: the app on the browser's Router, with the agent tools, the confirmation dialog
// for consequential agent steps, and a notice while offline. Load it from your page
// (`<script type="module" src="/src/…/shop/main.ts">`) and give `#app` a height, such as
// `#app { height: 100dvh }`.
//
// Sign-in is off, as anyone may shop. If your backend serves the session routes (`/api/auth/*`) and
// everyone has to sign in first, add `auth: true`.

export const app = createApp({
	name: "Quillmoor",
	routes: ShopRoute,
	title: (title) => `${title} · Quillmoor`,
	// one instance for every route: the app holds the route itself
	page: (h, context) => ShopApp(h, { key: "app", props: { route: context.route } }),
	agent: { allow, tasks },
	// what the basket says shows under the header, not in a toast
	toaster: false,
})

app.run()
