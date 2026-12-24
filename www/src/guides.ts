// The words of the Introduction, Installation and Updating pages, as data: the pages render it, and
// their Markdown twins print it, so the two can't drift apart.
import { agents } from "./agentsGuide.ts"
import { itemGuidePages } from "./pages.ts"
import { testing } from "./testingGuide.ts"

/** One piece of a guide. `words` takes `code` spans. */
export type GuideBlock =
	| { readonly words: string }
	| { readonly command: string; readonly label: string }
	| { readonly code: string; readonly label: string; readonly lang?: string }
	/** an item's install command, for every package manager */
	| { readonly install: string }
	/** an item's install line and API reference, for an item whose docs are this guide */
	| { readonly reference: string }
	| { readonly steps: ReadonlyArray<{ readonly title: string; readonly blocks: ReadonlyArray<GuideBlock> }> }
	| { readonly terms: ReadonlyArray<readonly [term: string, description: string]> }
	/** a live demo on the page; the Markdown twin leaves it out */
	| { readonly demo: "locale" }
	/** links to read next: pill buttons, or plain links with an arrow */
	| { readonly links: ReadonlyArray<{ readonly href: string; readonly label: string; readonly primary?: true }>; readonly pills?: true }

export interface GuideSection {
	readonly id: string
	readonly title: string
	readonly blocks: ReadonlyArray<GuideBlock>
}

export interface Guide {
	readonly path: string
	readonly title: string
	readonly description: string
	readonly trail: ReadonlyArray<{ readonly href?: string; readonly label: string }>
	readonly sections: ReadonlyArray<GuideSection>
}

const variantExample = `// a variant: a prop from a short list
DataGrid(h, { props: { label: "Deals", records, fields, density: "comfortable" } })

// a token group: themed around the piece
const wideColumns = stylex.createTheme(boardVars, { columnWidth: "360px" })
h.div.attrs(sx(wideColumns)).children(
  Board(h, { props: { label: "Pipeline", records, fields } }),
)

// a slot: your own markup in place of the piece's
RecordList(h, {
  props: { label: "Issues", records: matches, fields },
  slots: { empty: EmptyState(h, { title: "No matches", actions: [clearSearch] }) },
})`

const localeExample = `import { LocaleProvider, localeSource } from "./ui/uicontext/components/Locale.ts"
import { de } from "./ui/uicontext/components/locale/de.ts"

// an app from createApp takes it as an option: the page's lang and dir follow
// (give index.html the same <html lang="de-DE">, or development warns that they disagree)
export const app = createApp({
  routes: AppRoute,
  locale: { locale: "de-DE", currency: "EUR", timeZone: "Europe/Berlin", labels: de },
  page: (h, { route }) => ...,
})

// your own root component wraps its view instead
LocaleProvider(h, {
  props: { locale: "de-DE", currency: "EUR", timeZone: "Europe/Berlin", labels: de },
  view: (l) => h.div.attrs({ lang: l.locale, dir: l.direction }).children(app),
})

// a view function reads it through the component that calls it
const Page = Html.component({ name: "Page", reads: { locale: localeSource }, ... })`

const localeSwitchExample = `import { HtmlHead } from "effect/ui/html"
import { directionOf, LocaleProvider } from "./ui/uicontext/components/Locale.ts"
import { de } from "./ui/uicontext/components/locale/de.ts"

const Language = Schema.Literals(["en", "de"])
// "en" as in index.html's <html lang="en">, so the first load agrees with it
const languages = {
  en: { locale: "en", currency: "USD" },
  de: { locale: "de-DE", currency: "EUR", labels: de },
} as const

// leave createApp's locale out and wrap the shell in a component that holds the language
const Shell = Html.component({
  name: "Shell",
  model: Schema.Struct({ language: Language }),
  message: UiSchema.TaggedEnum({ PickedLanguage: { language: Language } }),
}).make({
  init: () => ({ language: "en" }),
  update: { PickedLanguage: ($, { language }) => $.evolve({ language }) },
  // the deepest head wins, so <html lang> and dir follow the pick
  head: ({ model }) => {
    const { locale } = languages[model.language]
    return [HtmlHead.lang(locale), HtmlHead.dir(directionOf(locale))]
  },
  view: (h, model) =>
    LocaleProvider(h, {
      props: languages[model.language],
      // pieces drawn in Shell's own view read the provider above Shell, so they go in a child
      view: (l) => h.div.attrs({ lang: l.locale, dir: l.direction }).children(Workspace(h, { key: "workspace" })),
    }),
})`

export const intro: Guide = {
	path: "/docs",
	title: "Introduction",
	description: "Components and app templates for Effect UI and Effect UI Native: web, iOS and Android.",
	trail: [],
	sections: [
		{ id: "how-it-works", title: "How it works", blocks: [
			{ words: "Run a piece's install command. The CLI copies its source, and the files it imports, into your app. From then on it's your code. A piece with an Effect UI Native view installs it as `<name>-native`. The CLI skips files you already have, so a piece added later uses your copy of a shared file, even an older one; Updating shows how to bring in a newer one and keep your edits." },
			{ words: "Change a piece in your app's own code around it, not in its file: a view function or component that passes what it takes. A file left as it was installed can be updated; a file edited inside is yours to merge." },
			{ install: "button" },
		] },
		{ id: "fit-together", title: "How the pieces fit", blocks: [
			{ words: "Every piece uses the same records, people and runs. A record in a table is the same record on a board or in a form. A run's status means the same on a canvas, a timeline and a list." },
			{ words: "Components never fetch or save data. They show what you pass in and ask for changes with events. Your app decides, then answers with an outcome." },
		] },
		{ id: "customize", title: "Customize a piece", blocks: [
			{ words: "A view function such as `Button` takes a `style` and applies it last. A stateful component such as `DataGrid` takes data, so it offers three ways in. Use the first one that fits." },
			{ terms: [
				["A variant", "A choice from a short list, set as a prop: `density`, `size`, `tone`. It's typed and agents can see it."],
				["A token group", "A value that isn't a short list, such as a column width or a chart color. Set it with `stylex.createTheme` on an element around the piece. The Styling section of a component's API reference lists its groups."],
				["A slot", "Different markup, not a different value: your own empty state, for example. Pass it in `slots`, styled with your own `sx`."],
			] },
			{ code: variantExample, label: "A variant, a token group and a slot" },
			{ words: "Don't reach into a component with a selector, pass it a class name, or give it a style prop typed `Schema.Any`. The next update to its markup breaks the first. Joined StyleX classes lose their order. A style in props is compared by reference, so the piece redraws on every render. If none of the three fits, edit the component's source: it's yours." },
		] },
		{ id: "whats-inside", title: "What’s inside", blocks: [
			{ terms: [
				["Primitives", "Buttons, inputs, badges and alerts."],
				["Components", "Whole features: a data grid, a board, a thread, run history."],
				["Blocks", "Screens built from components: an issue detail, an assistant panel, a run inspector."],
				["Templates", "Whole apps: an issue tracker, a team chat, a doc workspace."],
			] },
			{ links: [
				{ href: "/docs/installation", label: "Installation", primary: true },
				{ href: "/docs/components", label: "Browse components" },
				{ href: "/blocks", label: "Blocks and templates" },
			], pills: true },
		] },
	],
}

const overrides = `{
  "overrides": {
    "effect": "4.2.2"
  }
}`

const tsconfig = `{
  "extends": "./tsconfig.uicontext.json",
  "include": ["src"]
}`

const routes = `import { Route } from "effect/ui"

export const AppRoute = Route.union({
  Home: Route.make("/"),
  NotFound: Route.make("/*"),
})`

const appModule = `import { createApp } from "./ui/uicontext/components/app/createApp.ts"
import { AppFrame, frame } from "./ui/uicontext/components/AppFrame.ts"
import { sx } from "./ui/uicontext/components/Sx.ts"
import { AppRoute } from "./routes.ts"

export const app = createApp({
  routes: AppRoute,
  page: (h, { route }) =>
    AppRoute.match(route, {
      // frame.content is a page's padded column inside the frame
      Home: () => h.div.attrs(sx(frame.content)).children(h.h1.children("Hello")),
      NotFound: () => h.div.attrs(sx(frame.content)).children(h.h1.children("Page not found")),
    }),
  shell: (h, { page, route }) =>
    AppFrame(h, {
      app: { name: "My app", mark: "M", href: "/" },
      agentId: "app",
      current: route._tag === "Home" ? "home" : undefined,
      sections: [{ items: [{ id: "home", label: "Home", href: "/", icon: "grid" }] }],
      main: page,
    }),
})`

const entry = `import "./ui/uicontext/app-setup/webmcp.ts"
import "@fontsource-variable/inter"
import "./base.css"
import { app } from "./app.ts"

app.run()`

const html = `<!-- in <head>: the app paints to a phone's edges and keeps clear of its notch -->
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content" />
<!-- and shows the saved light or dark pick from the first paint -->
<script>try{var s=localStorage.getItem("uicontext-scheme");if(s==="light"||s==="dark")document.documentElement.dataset.scheme=s}catch(e){}</script>

<div id="app"></div>
<script type="module" src="/src/entry.ts"></script>`

const helloModel = `import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"

const Message = UiSchema.TaggedEnum({ ClickedOpen: {}, ClickedClose: {} })

export const HelloPage = Html.component({
  name: "HelloPage",
  model: Schema.Struct({ open: Schema.Boolean }),
  message: Message,
}).make({
  init: () => ({ open: false }),
  update: {
    ClickedOpen: ($) => $.evolve({ open: true }),
    ClickedClose: ($) => $.evolve({ open: false }),
  },
  view: (h, { open }) => h.p.children(open ? "Open" : "Closed"),
})`

const helloView = `import { Button } from "./ui/uicontext/components/Button.ts"
import { Dialog } from "./ui/uicontext/components/Dialog.ts"

  view: (h, { open }) =>
    h.div.children(
      Button(h, { tone: "primary" }).on("click", Message.ClickedOpen()).children("Say hello"),
      Dialog(h, {
        open,
        onOpenChange: () => Message.ClickedClose(),
        title: "Hello",
        description: "Your first dialog.",
        children: [],
        footer: [Button(h).on("click", Message.ClickedClose()).children("Close")],
      }),
    ),`

const helloRoute = `import { HelloPage } from "./HelloPage.ts"

Home: () => HelloPage(h, { key: "home" }),`

const signInRoutes = `export const AppRoute = Route.union({
  Home: Route.make("/"),
  // the owner's claim link and invitations open these
  Claim: Route.make("/claim", { search: { code: Schema.optional(Schema.String) } }),
  Join: Route.make("/join/:id", {
    params: { id: Schema.String },
    search: { code: Schema.optional(Schema.String) },
  }),
  NotFound: Route.make("/*"),
})`

const dealRoute = `Deal: Route.make("/deals/:id", { params: { id: Schema.String } }),`

const openPage = `import { Command, Router } from "effect/ui"
import { DataGrid } from "./ui/uicontext/components/DataGrid.ts"
import { only } from "./ui/uicontext/components/Emit.ts"
import { AppRoute } from "./routes.ts"

const open = (id: string) => Router.push(AppRoute, AppRoute.Deal({ params: { id } })).pipe(Command.asNoop)

// in update: the grid asks to open a row, and the app goes to its page
OpenedDeal: ($, { id }) => $.run(open(id)),

// in the view
DataGrid(h, {
  props: { label: "Deals", records, fields, openable: true },
  onEmit: only({ RequestedOpen: ({ item }) => Message.OpenedDeal({ id: item }) }),
})`

const followLink = `import { Command } from "effect/ui"
import { BackOr, FollowLink } from "./ui/uicontext/components/app/FollowLink.ts"

// a record's page is a route of this app: its link is followed, as a click on the link would
const open = (id: string) => FollowLink.make({ href: \`/deals/\${id}\` }).pipe(Command.asNoop)

// in update: the list asks to open a record
RequestedOpen: ($, { item }) => $.run(open(item)),
// Escape goes back to where the page was opened from, or to the list when it wasn't
PressedEscape: ($) => $.run(BackOr.make({ href: "/" }).pipe(Command.asNoop)),`

const appLayer = `import { Layer, Logger } from "effect"
import { Api } from "./Api.ts"

export const app = createApp({
  // routes, page and shell as before
  layer: Layer.mergeAll(Api.layer, Logger.layer([Logger.consoleJson])),
})`

const dataModule = `import { Command, Query } from "effect/ui"
import { Effect, Schema } from "effect"

export const Invoice = Schema.Struct({ id: Schema.String, customer: Schema.String, total: Schema.Number })

const store: Array<typeof Invoice.Type> = []

/** Every invoice. Fetch from your server here; this one keeps them in memory. */
export class ListInvoices extends Query.Service<ListInvoices>()("app/ListInvoices", {
  args: {},
  success: Schema.Array(Invoice),
  staleTime: "10 seconds",
}) {
  static readonly layer = this.toLayer(() => Effect.sync(() => [...store]))
}

/** Adds one, and reloads every list that shows them. */
export class CreateInvoice extends Command.Service<CreateInvoice>()("app/CreateInvoice", {
  args: { customer: Schema.String, total: Schema.Number },
  success: Schema.String,
  invalidates: () => [ListInvoices],
}) {
  static readonly layer = this.toLayer((args) => Effect.sync(() => {
    const id = String(store.length + 1)
    store.push({ id, ...args })
    return id
  }))
}`

const dataPage = `import { Command, Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { Button } from "./ui/uicontext/components/Button.ts"
import { QueryView } from "./ui/uicontext/components/QueryView.ts"
import { CreateInvoice, ListInvoices } from "./invoices.ts"

const Message = UiSchema.TaggedEnum({ ClickedAdd: {} })

const InvoicesPageNoDeps = Html.component({
  name: "InvoicesPage",
  model: Schema.Struct({}),
  message: Message,
  queries: { invoices: { query: ListInvoices, args: () => ({}) } },
}).make({
  init: () => ({}),
  update: {
    // the list reloads by itself: CreateInvoice invalidates ListInvoices
    ClickedAdd: ($) => $.run(CreateInvoice.make({ customer: "Acme", total: 1200 }).pipe(Command.asNoop)),
  },
  view: (h) =>
    h.div.children(
      Button(h).on("click", Message.ClickedAdd()).children("Add an invoice"),
      QueryView(h, h.queries.invoices, {
        label: "Loading invoices",
        ready: (invoices) => h.ul.children(invoices.map((invoice) => h.li.key(invoice.id).children(invoice.customer))),
      }),
    ),
})

// the page brings what its queries and commands run on
export const InvoicesPage = InvoicesPageNoDeps.pipe(Component.provide([ListInvoices.layer, CreateInvoice.layer]))`

const signInApp = `export const app = createApp({
  routes: AppRoute,
  auth: true,
  page: (h, { route, me }) =>
    AppRoute.match(route, {
      Home: () => h.h1.children(\`Hello, \${me.name}\`),
      Claim: () => h.h1.children("Welcome"),
      Join: () => h.h1.children("Welcome"),
      NotFound: () => h.h1.children("Page not found"),
    }),
})`

const savedDataApp = `import { savedData } from "./ui/uicontext/components/app/SavedData.ts"

export const app = createApp({
  // routes, page and shell as before
  auth: true,
  layer: savedData({ prefix: "invoices", maxAge: "7 days" }),
})

// src/data.ts: each query to keep says so
export class ListInvoices extends Query.Service<ListInvoices>()("app/ListInvoices", {
  args: {},
  success: Schema.Array(Invoice),
  staleTime: "10 seconds",
  persist: true,
}) { /* its layer, as before */ }`

const openSavedData = `import { KeyValueStore } from "effect/persistence"
import { QueryPersistence } from "effect/ui"

layer: QueryPersistence.layerKvs({ prefix: "invoices", maxAge: "7 days" }).pipe(
  Layer.provide(KeyValueStore.layerStorage(() => localStorage)),
),`

const viteMerge = `import { DevToolsVite } from "@effect/ui-devtools/node"
import stylex from "@stylexjs/unplugin"

export default defineConfig({
  plugins: [
    stylex.vite({ devMode: "full", useCSSLayers: true, lightningcssOptions: { targets: {} } }),
    DevToolsVite.plugin(), // under \`vite dev\` only
    // your other plugins
  ],
})`

const componentsJson = `{
  "style": "new-york",
  "tsx": true,
  "rsc": false,
  "tailwind": { "css": "src/base.css", "baseColor": "neutral" },
  "aliases": {
    "components": "@/components",
    "ui": "@/components/ui",
    "lib": "@/lib",
    "utils": "@/lib/utils",
    "hooks": "@/hooks"
  }
}`

const themeObject = `import { defineTheme } from "./ui/uicontext/components/theme/custom.ts"

export const brand = defineTheme({
  accent: { light: "#0f766e", dark: "#5eead4" },
  density: { listRow: "40px" },
  corner: { control: "10px" },
})`

const themeApply = `// web
h.div.attrs(themeAttrs(createAppTheme(brand))).children(app)

// Native
ThemeProvider(h, { props: { theme: brand }, view: (t) => screens })`

export const installation: Guide = {
	path: "/docs/installation",
	title: "Installation",
	description: "Set up a web app, add UiContext to one you have, or start an Effect UI Native app.",
	trail: [{ href: "/docs", label: "Docs" }, { label: "Installation" }],
	sections: [
		{ id: "new-app", title: "Start a web app", blocks: [{ steps: [
			{ title: "Create a Vite app", blocks: [
				{ command: "npm create vite@latest my-app -- --template vanilla-ts", label: "Copy the create command" },
				{ command: "cd my-app", label: "Copy the cd command" },
				{ command: "npm install", label: "Copy the install command" },
			] },
			{ title: "Pin Effect", blocks: [
				{ words: "Add these `overrides` to `package.json` so every item uses the same `effect`. With npm, also add an `.npmrc`, or npm saves a range and refuses its own override." },
				{ code: overrides, label: "the overrides", lang: "json" },
				{ code: "save-exact=true", label: ".npmrc", lang: "text" },
			] },
			{ title: "Add the setup and the shell", blocks: [
				{ words: "The setup brings the Vite config with StyleX, a base stylesheet and TypeScript settings. Inter is the face the type is tuned for." },
				{ command: "npx shadcn@latest add https://uicontext.com/r/app-setup.json https://uicontext.com/r/app-bootstrap.json https://uicontext.com/r/app-frame.json", label: "Copy the setup command" },
				{ command: "npm install @fontsource-variable/inter", label: "Copy the font command" },
				{ words: "Point `tsconfig.json` at the shared settings:" },
				{ code: tsconfig, label: "tsconfig.json", lang: "json" },
			] },
			{ title: "Write the routes, the app and the entry", blocks: [
				{ words: "`src/routes.ts` lists the pages:" },
				{ code: routes, label: "src/routes.ts" },
				{ words: "`src/app.ts` says what each one shows and what frames it:" },
				{ code: appModule, label: "src/app.ts" },
				{ words: "`src/entry.ts` starts it:" },
				{ code: entry, label: "src/entry.ts" },
				{ words: "Point `index.html` at the entry instead of `main.ts`, then delete the template's `src/main.ts`, `counter.ts`, `style.css` and `typescript.svg`:" },
				{ code: html, label: "index.html", lang: "html" },
			] },
			{ title: "Run it", blocks: [
				{ command: "npm run dev", label: "Copy the dev command" },
				{ words: "The corner of the page opens the Effect UI DevTools: every message, what it changed, and the page as it was at each one. An agent reads the same from `http://127.0.0.1:4774/mcp`. They run in development only." },
				{ links: [{ href: "/docs/app#hello-dialog", label: "Your first component" }, { href: "/blocks", label: "Or start from a template" }] },
			] },
		] }] },
		{ id: "existing-app", title: "Add to an existing app", blocks: [
			{ words: "Install the setup without `--overwrite`. The CLI skips files you already have, so merge them by hand: add the StyleX and DevTools plugins below to your Vite config, keeping `useCSSLayers` and the empty `targets`; copy the `@layer priority1` reset from `src/base.css`, extend `tsconfig.uicontext.json`, import `./ui/uicontext/app-setup/webmcp.ts` first in your entry." },
			{ command: "npx shadcn@latest add https://uicontext.com/r/app-setup.json", label: "Copy the setup command for an existing app" },
			{ code: viteMerge, label: "the Vite plugins" },
		] },
		{ id: "monorepo", title: "Install into a monorepo", blocks: [
			{ words: "Put the `overrides` in the root `package.json`. Add this `components.json` to the app's package, then pass `--cwd`. The CLI needs `style` and `tailwind` in it; UiContext ignores them." },
			{ code: componentsJson, label: "apps/web/components.json", lang: "json" },
			{ command: "npx shadcn@latest add --cwd apps/web https://uicontext.com/r/app-setup.json https://uicontext.com/r/app-bootstrap.json", label: "Copy the workspace install command" },
		] },
		{ id: "theme", title: "Set your own primary and feel", blocks: [
			{ words: "The accent is your primary: buttons, links, selection, the focus ring and the first chart series. Maroon is the default. A theme is one object, for the web and Native alike: the accent, and any token you want to change, by its group and name. Set only the accent and the focus ring, the text on it and its pressed step follow." },
			{ code: themeObject, label: "src/brand.ts" },
			{ words: "Apply it where your app renders. Everything inside follows, in light and dark. Rows and controls still reach 44px under a finger, and less motion still drops travel:" },
			{ code: themeApply, label: "src/app.ts" },
			{ words: "Or build one in the theme editor: pick a base gray, your accent and a design language for the feel, then export the Theme file and install it:" },
			{ links: [{ href: "/themes/editor", label: "Open the theme editor" }] },
			{ command: "npx shadcn@latest add https://uicontext.com/r/themes.json ./uicontext-theme.json", label: "Copy the theme install command" },
			{ words: "A language as it ships applies by name: `sx(...roomy)` from `themes.stylex.ts` on the web, `name: \"roomy\"` on Native. Your theme lays over it on both." },
		] },
		{ id: "native", title: "Effect UI Native", blocks: [
			{ words: "Renders native views through Fabric, in Expo or any React Native app." },
			{ words: "A native view takes the web view's props and the same tokens; a stateful piece shares its Model and update too. It installs as its name plus `-native`, and its page shows that line. Tab Bar is native-only: `tab-bar-native`." },
			{ steps: [
				{ title: "Create an Expo app with a development build", blocks: [
					{ command: "npx create-expo-app@latest my-app --template blank-typescript && cd my-app && npx expo install expo-dev-client", label: "Copy the Expo create command" },
					{ words: "In `app.json`, set `userInterfaceStyle` to `\"automatic\"`. Expo's template sets `\"light\"`, and the app never sees dark mode." },
				] },
				{ title: "Add the native setup and its entry", blocks: [
					{ command: "npx shadcn@latest add https://uicontext.com/r/native-setup.json && npm pkg set main=index.js && rm App.tsx index.ts", label: "Copy the native setup command" },
					{ words: "`index.js` first loads what a phone's engine lacks, such as Intl's plural rules. Keep that line when you point it at your own root or a template's `native/main.ts`." },
				] },
				{ title: "Add pieces and run it", blocks: [
					{ words: "Keep your screens out of a `src/app` folder: Expo Router takes that as its root." },
					{ command: "npx shadcn@latest add https://uicontext.com/r/button-native.json https://uicontext.com/r/inbox-native.json", label: "Copy the native pieces command" },
					{ words: "The CLI installs packages with npm. Let Expo move native modules, such as the icons' `react-native-svg`, the clipboard's `@react-native-clipboard/clipboard`, the video player's `react-native-video` and the call's `expo-camera`, to the builds its SDK supports, then build and run. Build again after a piece brings a new native module." },
					{ command: "npx expo install --fix && npx expo run:ios", label: "Copy the run command" },
				] },
				{ title: "Turn on pointer events for pinch", blocks: [
					{ words: "Two-finger pinch, as on the canvas, needs React Native's pointer events to tell the fingers apart. The native setup brings a config plugin that turns them on, on iOS and Android. List it in `app.json`, then build again:" },
					{ code: "\"plugins\": [\"./plugins/pointer-events.cjs\"]", label: "pointer events" },
					{ words: "It adds `RCTSetDispatchW3CPointerEvents(true)` to the AppDelegate and `ReactFeatureFlags.dispatchPointerEvents = true` to MainApplication each time Expo makes the native projects." },
				] },
			] },
		] },
	],
}

const lockExample = `{
  "registry": "checkfu/uicontext",
  "items": {
    "app-shell": {
      "ref": "7e6327ed034dbc3fb4fd6a03eb48a5267f971efe",
      "files": {
        "src/ui/uicontext/components/AppShell.ts": "sha256-…",
        "src/ui/uicontext/components/appShell.stylex.ts": "sha256-…"
      }
    }
  }
}`

const statusExample = `app-shell @ 7e6327e
session @ 7e6327e

Changed since install (keep these edits when you update):
  edited  src/ui/uicontext/components/AppShell.ts  (app-shell)`

const updateExample = `updated     src/ui/uicontext/components/AppShell.ts
merged      src/ui/uicontext/components/appShell.stylex.ts
conflict    src/ui/uicontext/components/Shell.ts  (1 hunk carries markers)

1 file came out with conflict markers. Fix them, then record:
  node scripts/uicontext-lock.ts record 8c41d2f app-shell`

export const updating: Guide = {
	path: "/docs/updating",
	title: "Updating",
	description: "Record the commit each item came from. `update` then brings in a newer commit and keeps your edits.",
	trail: [{ href: "/docs", label: "Docs" }, { label: "Updating" }],
	sections: [
		{ id: "lock", title: "Record what you installed", blocks: [
			{ words: "Every item installs `scripts/uicontext-lock.ts`. After an install, record the items and the commit you installed them from, and commit `uicontext.lock.json` with the files." },
			{ words: "An install from uicontext.com comes from the newest commit that passed every check. This prints its full SHA:" },
			{ command: "curl -s https://uicontext.com/r/commit.txt", label: "Copy the command that prints the installed commit" },
			{ command: "node scripts/uicontext-lock.ts record <sha> app-setup app-bootstrap app-shell", label: "Copy the record command" },
			{ code: lockExample, label: "uicontext.lock.json", lang: "json" },
			{ words: "A release is a tag. `https://uicontext.com/r/version.txt` names the one the site serves, and a lock may record it by its name instead of a commit: `record v0.0.1 app-shell`." },
			{ words: "The lock holds a hash of each file as installed, so `status` can tell which files you have edited since:" },
			{ command: "node scripts/uicontext-lock.ts status", label: "Copy the status command" },
			{ code: statusExample, label: "the status output", lang: "text" },
			{ words: "A file you copied by hand, from no install, is given the commit it came from:" },
			{ command: "node scripts/uicontext-lock.ts adopt <sha> src/ui/uicontext/components/Composer.ts", label: "Copy the adopt command" },
		] },
		{ id: "update", title: "Update an item", blocks: [
			{ words: "Start from a clean working tree. `update` brings the item's files, and the files it installs with, to a newer commit. A file you have not edited is replaced. Where you edited and upstream changed other lines, both edits stay. Where both changed the same lines, the file is written with conflict markers, and nothing is recorded until you fix them." },
			{ command: "node scripts/uicontext-lock.ts update <sha> app-shell", label: "Copy the update command" },
			{ code: updateExample, label: "the update output", lang: "text" },
			{ words: "It needs git on your path, and reads the files from GitHub. `--dry-run` says what would change and writes nothing. `--source <dir>` reads them from a checkout of the repository instead." },
			{ command: "node scripts/uicontext-lock.ts record <sha> app-shell", label: "Copy the record command" },
			{ words: "When every file merged, the lock already names the new commit. After a conflict, record it once the markers are gone. Commit the files with the lock: the lock's diff then shows which items moved, and from which commit." },
			{ words: "The kit's tests run against the installed copy, so bring in the new commit's and run them first: `node scripts/uicontext-tests.ts add --overwrite app-shell`, then `npx vitest run test/uicontext`." },
		] },
		{ id: "reset", title: "Reset an item you have not edited", blocks: [
			{ words: "`--overwrite` replaces the item's files, and the files it imports, with that commit's, whatever was changed in them. Use it only for an item you have not edited. Use a full SHA, such as the one `commit.txt` prints: the CLI doesn't take a short one." },
			{ command: "npx shadcn@latest add checkfu/uicontext/app-shell#<sha> --overwrite", label: "Copy the reset command" },
			{ command: "node scripts/uicontext-lock.ts record <sha> app-shell", label: "Copy the record command" },
		] },
	],
}

const guidePage = (path: string) => {
	const page = itemGuidePages.find((candidate) => candidate.path === path)!
	return { path, title: page.title, description: page.description, trail: [{ href: "/docs", label: "Docs" }, { label: page.label }] }
}

export const appGuide: Guide = {
	...guidePage("/docs/app"),
	sections: [
		{ id: "start", title: "Routes and pages", blocks: [
			{ words: "Give `createApp` your routes and what each one shows. Sign-in stays off until you turn it on, and the shell is whatever you pass. Installation sets one up, one file at a time." },
			{ links: [{ href: "/docs/installation#new-app", label: "Start a web app" }] },
		] },
		{ id: "hello-dialog", title: "Your first component: a dialog", blocks: [
			{ words: "A button that opens a dialog, in four steps. The dialog never opens itself: your Model says whether it's open, and its messages ask to change that." },
			{ steps: [
				{ title: "Install Button and Dialog", blocks: [
					{ command: "npx shadcn@latest add https://uicontext.com/r/button.json https://uicontext.com/r/dialog.json", label: "Copy the Button and Dialog command" },
				] },
				{ title: "Keep whether it's open", blocks: [
					{ words: "`src/HelloPage.ts` holds `open` in its Model, and two messages that set it." },
					{ code: helloModel, label: "src/HelloPage.ts" },
				] },
				{ title: "Draw the button and the dialog", blocks: [
					{ words: "Replace the view. Escape and a click outside call `onOpenChange`, which sends the same message as the Close button." },
					{ code: helloView, label: "the view" },
				] },
				{ title: "Show it on Home", blocks: [
					{ code: helloRoute, label: "src/app.ts" },
					{ words: "Press Say hello: the dialog opens, takes focus, and gives it back to the button when it closes." },
				] },
			] },
		] },
		{ id: "open-page", title: "Go to another page", blocks: [
			{ words: "A link goes there by itself. To go from code, such as when a list asks to open a record, run `Router.push` with the route. Add the route first." },
			{ code: dealRoute, label: "src/routes.ts" },
			{ words: "A piece's `onEmit` object must handle every event it sends; `only` handles the ones you name and drops the rest." },
			{ code: openPage, label: "a page that opens a record" },
			{ words: "`createApp` also provides two Commands for moving by address. `FollowLink` follows an `href` as a click on a link to it would: a page of the app opens inside it, anything else is a full page load. `BackOr` goes back one entry when the history has one, and follows its `href` when the page was opened from its address, so going back never leaves the app. End both with `Command.asNoop`; the app's entry provides them, so a page needs no Layer of its own." },
			{ code: followLink, label: "following a link, and going back or else to a page" },
			{ words: "A link to a `#hash` lands on its element once the element renders: after each navigation the app waits up to five seconds for it, and stops if you scroll, click or type first." },
		] },
		{ id: "load-data", title: "Load and change data", blocks: [
			{ words: "A Query reads, a Command writes. Each is a service with a Schema for what it returns; the page lists its queries, and the kit loads them, caches them and reloads what a Command `invalidates`." },
			{ code: dataModule, label: "src/invoices.ts" },
			{ words: "`QueryView` shows the loading and failed states, then your list. To act on a Command's result, turn it into a message with `Command.map`." },
			{ code: dataPage, label: "src/InvoicesPage.ts" },
		] },
		{ id: "services", title: "Provide your own services", blocks: [
			{ words: "`layer` gives every page and Command your services: an API client, a logger, telemetry. It can use the Router and fetch, and an `HttpClient` in it replaces the browser's fetch everywhere, sign-in included. `app.run()` doesn't typecheck while a page needs a service nothing provides." },
			{ code: appLayer, label: "src/app.ts" },
		] },
		{ id: "sign-in", title: "Add sign-in", blocks: [
			{ words: "Sign-in is off until your server serves the session routes at `/api/auth/*`. Then turn it on: people sign in before the app, and each page gets `me`, who is signed in." },
			{ code: signInApp, label: "src/app.ts" },
			{ words: "Move the routes with `auth: { paths: \"/auth\" }`. Add `Claim` and `Join` routes for the owner's claim link and invitations:" },
			{ code: signInRoutes, label: "src/routes.ts" },
		] },
		{ id: "saved-data", title: "Open with the last data", blocks: [
			{ words: "`savedData` keeps loaded data in the browser between visits: a page opens with its last data at once, then refreshes. It's off until you add it to `layer`, and it keeps only the queries marked `persist: true`." },
			{ code: savedDataApp, label: "src/app.ts" },
			{ words: "The data belongs to one person. The app still waits for `/api/auth/me`, so nothing shows before the server says who is signed in, and offline it opens at sign-in. If that isn't the person it was saved for, the data is cleared and the page reloads before anything is drawn. Signing out clears it at once, reloads the page, and reloads every other open tab, so unsaved typing there is lost. Sign out with the kit's `SignOut`; if you end the session another way, the data goes the next time the app asks who is signed in." },
			{ words: "Data is dropped once it's older than `maxAge`, or no longer fits the query's Schema. Pass a new `version` when an answer keeps its shape but changes its meaning. A paged list keeps every page it had loaded, and a stream its latest value. Queries with a `Schema.Redacted` field are never saved. The rest sits unencrypted in `localStorage`, about 5 MB for the whole origin, so leave `persist` off anything that shouldn't be on the device." },
			{ words: "`savedData` saves nothing without sign-in. If an app has none and its data is nobody's in particular, use Effect UI's own Layer:" },
			{ code: openSavedData, label: "src/app.ts" },
		] },
		{ id: "install", title: "Install", blocks: [{ reference: "app-bootstrap" }] },
	],
}

export const localization: Guide = {
	...guidePage("/docs/localization"),
	sections: [
		{ id: "locale", title: "One locale for the app", blocks: [
			{ words: "Set the locale once: `createApp`'s `locale` option, or `LocaleProvider` around your own root. Every piece inside takes its language, number, date and money formats, time zone, reading direction and screen-reader labels from it. A piece's own `locale` prop still wins." },
			{ demo: "locale" },
			{ code: localeExample, label: "One locale for the app" },
			{ words: "A view function such as `QueryView` or `Button` takes its labels through the component that calls it, so that component needs `reads: { locale: localeSource }`. Without it the labels stay English, and in development the console names the component." },
		] },
		{ id: "switch", title: "Switch at runtime", blocks: [
			{ words: "Keep the language in a component's Model and pass the picked one to `LocaleProvider`. Every piece inside changes at once, and keeps its state." },
			{ code: localeSwitchExample, label: "A language switch" },
		] },
		{ id: "labels", title: "Labels in other languages", blocks: [
			{ words: "Each piece keeps its English labels in `locale/en/<piece>.ts` and ships only those. A translation such as `de` is typed against all of them, in `locale/en.ts`, so a missing key fails to compile. Keys it doesn't change stay English. Arabic, Hebrew, Persian and Urdu read right to left without being told." },
			{ words: "German, French, Spanish, Japanese and Arabic come ready. Install the ones you need, such as German:" },
			{ install: "german-labels" },
			{ words: "The others are `french-labels`, `spanish-labels`, `japanese-labels` and `arabic-labels`." },
		] },
		{ id: "install", title: "Install", blocks: [{ reference: "locale" }] },
	],
}

export const canvasModel: Guide = {
	...guidePage("/docs/canvas-model"),
	sections: [
		{ id: "model", title: "The model", blocks: [
			{ words: "Canvas draws the scene this model keeps: its shapes, the camera and the undo history. Each change is a pure function from one scene to the next, so you can test it on a server." },
			{ links: [{ href: "/docs/components/canvas", label: "Canvas" }] },
		] },
		{ id: "install", title: "Install", blocks: [{ reference: "canvas-model" }] },
	],
}

export const guides: ReadonlyArray<Guide> = [intro, installation, updating, agents, testing, appGuide, localization, canvasModel]

/** A guide's table of contents: each section's id and title. */
export const guideLinks = (guide: Guide) => guide.sections.map(({ id, title }) => [id, title] as const)
