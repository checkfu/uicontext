import { createApp } from "../../app/createApp.ts"
import { accountOf } from "../shared/account.ts"
import { allow, tasks } from "./agent.ts"
import { EmailApp } from "./App.ts"
import { MailRoute } from "./routes.ts"

// The browser entry: the app on the browser's Router, with the agent tools, the confirmation dialog
// for consequential agent steps, and a notice while offline. Load it from your page
// (`<script type="module" src="/src/…/email/main.ts">`) and give `#app` a height, such as
// `#app { height: 100dvh }`.
//
// Sign-in is off. Once your backend serves the session routes (`/api/auth/*`), add `auth: true`:
// people sign in first, and the sidebar shows who they are. Then `layer: savedData({ prefix: "inkwell",
// maxAge: "7 days" })`, from `app/SavedData.ts`, opens the inbox with its last conversations while it
// refreshes, and clears them on sign-out.

export const app = createApp({
	name: "Inkwell",
	routes: MailRoute,
	title: (title) => `${title} · Inkwell`,
	// one instance for every route: the app holds the route itself
	page: (h, context) => EmailApp(h, { key: "app", props: { route: context.route, account: accountOf(context) } }),
	agent: { allow, tasks },
	// the app draws its own Toaster, with Undo on its toasts
	toaster: false,
})

app.run()
