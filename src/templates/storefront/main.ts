import { createApp } from "../../app/createApp.ts"
import { accountOf } from "../shared/account.ts"
import { allow, tasks } from "./agent.ts"
import { StorefrontApp } from "./App.ts"
import { SHOP_NAME } from "./components/ShopFrame.ts"
import { StoreRoute } from "./routes.ts"

// The browser entry: the shop on the browser's Router, with the agent tools, the confirmation dialog
// for consequential agent steps, and a notice while offline. Load it from your page
// (`<script type="module" src="/src/…/storefront/main.ts">`) and give `#app` a height, such as
// `#app { height: 100dvh }`.
//
// The shopper's screens render on the server as they do here: pass the same `StorefrontApp` to your
// server's renderer and hydrate with this entry. Sign-in is off, since shoppers browse without an
// account; put /admin behind your own sign-in, or turn `auth` on for an admin-only deployment.

export const app = createApp({
	name: SHOP_NAME,
	routes: StoreRoute,
	title: (title) => `${title} · ${SHOP_NAME}`,
	// one instance for every route: the app holds the route and the bag itself
	page: (h, context) => StorefrontApp(h, { key: "app", props: { route: context.route, account: accountOf(context) } }),
	agent: { allow, tasks },
	// the app draws its own Toaster, with Undo on its toasts
	toaster: false,
})

app.run()
