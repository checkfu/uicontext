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
	description: "Components and app templates for Effect UI and StyleX. Installing one copies its source into your app.",
	trail: [],
	sections: [
		{ id: "how-it-works", title: "How it works", blocks: [
			{ words: "Run a component's install command. The CLI copies its source, and the files it imports, into your app. From then on it's your code." },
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
				["Templates", "Whole apps: an issue tracker, a CRM, a team chat."],
			] },
			{ links: [
				{ href: "/docs/installation", label: "Installation", primary: true },
				{ href: "/docs/components", label: "Browse components" },
				{ href: "/docs/ai-interfaces", label: "AI interfaces" },
			], pills: true },
		] },
	],
}

const overrides = `{
  "overrides": {
    "effect": "4.2.0"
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
import { AppShell } from "./ui/uicontext/components/AppShell.ts"
import { Nav } from "./ui/uicontext/components/Nav.ts"
import { AppRoute } from "./routes.ts"

export const app = createApp({
  routes: AppRoute,
  page: (h, { route }) =>
    AppRoute.match(route, {
      Home: () => h.h1.children("Hello"),
      NotFound: () => h.h1.children("Page not found"),
    }),
  shell: (h, { page, route }) =>
    AppShell(h, {
      props: { label: "Workspace" },
      onEmit: () => undefined,
      slots: {
        sidebar: Nav(h, {
          props: {
            label: "Workspace",
            current: route._tag === "Home" ? "home" : "",
            sections: [{ id: "pages", items: [{ id: "home", label: "Home", href: "/" }] }],
          },
          onEmit: () => undefined,
        }),
        main: page,
      },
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

const newAppTree = `my-app/
├─ index.html
├─ package.json            overrides for effect
├─ tsconfig.json           extends tsconfig.uicontext.json
├─ tsconfig.uicontext.json app-setup
├─ vite.config.ts          app-setup
├─ scripts/
│  └─ uicontext-lock.ts    app-setup
└─ src/
   ├─ base.css             app-setup
   ├─ entry.ts             app.run()
   ├─ app.ts               createApp({ … })
   ├─ routes.ts            AppRoute
   └─ ui/uicontext/        installed source you own
      ├─ app-setup/webmcp.ts
      └─ components/
         ├─ app/createApp.ts
         ├─ AppShell.ts
         └─ Nav.ts`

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

const openPage = `import { Command, Router } from "effect/ui"
import { AppRoute } from "./routes.ts"

const open = (id: string) => Router.push(AppRoute, AppRoute.Deal({ params: { id } })).pipe(Command.asNoop)

// in update: the grid asks to open a row, and the app goes to its page
OpenedDeal: ($, { id }) => $.run(open(id)),

// in the view
DataGrid(h, {
  props: { label: "Deals", records, fields, openable: true },
  onEmit: only({ RequestedOpen: ({ item }) => Message.OpenedDeal({ id: item }) }),
})`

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

const viteMerge = `import stylex from "@stylexjs/unplugin"

export default defineConfig({
  plugins: [
    stylex.vite({ devMode: "full", useCSSLayers: true, lightningcssOptions: { targets: {} } }),
    // your other plugins
  ],
})`

const ownRoot = `import { Me, SignOut, authPathsLayer } from "./ui/uicontext/components/Session.ts"
import { AuthGate } from "./ui/uicontext/components/app/AuthGate.ts"

// in your root component
queries: { me: { query: Me, args: () => ({}) } },
view: (h, { route }) =>
  AuthGate(h, {
    session: h.queries.me,
    arrival: { _tag: "SignIn" },
    signedIn: (me) => Shell(h, { key: me.id, props: { route, me } }),
  }),

// and its Layers, with your session routes
export const App = AppNoDeps.pipe(
  Component.provide(Layer.mergeAll(Me.layer, SignOut.layer).pipe(Layer.provideMerge(authPathsLayer("/auth")))),
)`

const workspaceRoot = `{
  "private": true,
  "workspaces": {
    "packages": ["apps/*", "packages/*"],
    "catalog": {
      "effect": "4.2.0",
      "@stylexjs/stylex": "0.19.2",
      "@stylexjs/unplugin": "0.19.2",
      "vite": "8.3.8"
    }
  },
  "overrides": {
    "effect": "4.2.0"
  }
}`

const workspaceApp = `{
  "name": "@acme/web",
  "dependencies": {
    "effect": "catalog:",
    "@stylexjs/stylex": "catalog:"
  }
}`

const monorepoTree = `acme/
├─ package.json            workspaces, catalog and overrides
└─ apps/
   └─ web/
      ├─ components.json   marks the package the CLI installs into
      ├─ package.json
      ├─ tsconfig.json
      ├─ vite.config.ts
      └─ src/ui/uicontext/ installed source`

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

export const installation: Guide = {
	path: "/docs/installation",
	title: "Installation",
	description: "Start a new app, add UiContext to an existing one, install into one package of a monorepo, or start a phone app.",
	trail: [{ href: "/docs", label: "Docs" }, { label: "Installation" }],
	sections: [
		{ id: "new-app", title: "Start a new app", blocks: [{ steps: [
			{ title: "Create a Vite app", blocks: [
				{ command: "npm create vite@latest my-app -- --template vanilla-ts", label: "Copy the create command" },
				{ command: "cd my-app", label: "Copy the cd command" },
				{ words: "Install once now. The CLI then sees your lockfile and adds packages with the same package manager." },
				{ command: "npm install", label: "Copy the install command" },
			] },
			{ title: "Pin Effect", blocks: [
				{ words: "Effect UI ships in `effect`. Add these `overrides` to `package.json` so every item uses the same `effect`. Bun needs them before `add`." },
				{ code: overrides, label: "the overrides", lang: "json" },
				{ words: "With npm, also add an `.npmrc`. Otherwise npm saves `^4.2.0` and then refuses its own override." },
				{ code: "save-exact=true", label: ".npmrc", lang: "text" },
			] },
			{ title: "Add the app setup", blocks: [
				{ words: "This installs the Vite config with StyleX, a base stylesheet and shared TypeScript settings, plus two dev helpers." },
				{ command: "npx shadcn@latest add https://uicontext.com/r/app-setup.json", label: "Copy the app setup command" },
				{ words: "Then point `tsconfig.json` at the shared settings:" },
				{ code: tsconfig, label: "tsconfig.json", lang: "json" },
			] },
			{ title: "Add the bootstrap and the shell", blocks: [
				{ command: "npx shadcn@latest add https://uicontext.com/r/app-bootstrap.json https://uicontext.com/r/app-shell.json https://uicontext.com/r/sidebar.json", label: "Copy the bootstrap command" },
				{ words: "And Inter, the face the type is tuned for. Without it, headlines fall back to the system's sans and read cramped." },
				{ command: "npm install @fontsource-variable/inter", label: "Copy the font command" },
			] },
			{ title: "Write the routes, the app and the entry", blocks: [
				{ words: "`src/routes.ts` lists the pages: one Home, and a catch-all for the rest." },
				{ code: routes, label: "src/routes.ts" },
				{ words: "`src/app.ts` says what each route shows and what frames it." },
				{ code: appModule, label: "src/app.ts" },
				{ words: "`src/entry.ts` starts it. Replace the template's `main.ts` with it in `index.html`:" },
				{ code: entry, label: "src/entry.ts" },
				{ code: html, label: "index.html", lang: "html" },
			] },
			{ title: "Run it", blocks: [
				{ command: "npm run dev", label: "Copy the dev command" },
				{ words: "Your app now has these files:" },
				{ code: newAppTree, label: "the app's files", lang: "text" },
			] },
		] }] },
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
			{ words: "A link goes there by itself. To go from code, such as when a list asks to open a record, run `Router.push` with the route." },
			{ code: openPage, label: "a page that opens a record" },
		] },
		{ id: "sign-in", title: "Add sign-in", blocks: [
			{ words: "Sign-in is off until your server serves the session routes at `/api/auth/*`. Then turn it on: people sign in before the app, and each page gets `me`, who is signed in." },
			{ code: signInApp, label: "src/app.ts" },
			{ words: "Move the routes with `auth: { paths: \"/auth\" }`. Add `Claim` and `Join` routes for the owner's claim link and invitations:" },
			{ code: signInRoutes, label: "src/routes.ts" },
		] },
		{ id: "existing-app", title: "Add to an existing app", blocks: [
			{ words: "Install the setup without `--overwrite`. The CLI skips the files you already have, so merge these by hand:" },
			{ command: "npx shadcn@latest add https://uicontext.com/r/app-setup.json", label: "Copy the setup command for an existing app" },
			{ steps: [
				{ title: "Vite", blocks: [
					{ words: "Add the StyleX plugin to your config. Keep `useCSSLayers` and the empty `targets`, which keep `light-dark()` colors as written." },
					{ code: viteMerge, label: "the Vite plugin" },
				] },
				{ title: "Base stylesheet", blocks: [
					{ words: "Copy the `@layer priority1 { … }` reset and the `color-scheme` rules from `src/base.css` into your stylesheet. Rules outside that layer win over every component style." },
				] },
				{ title: "TypeScript", blocks: [
					{ words: "Extend `tsconfig.uicontext.json`, or set `strict`, `exactOptionalPropertyTypes`, `verbatimModuleSyntax` and `allowImportingTsExtensions`, with `ES2023` and `DOM` in `lib`." },
				] },
				{ title: "Entry", blocks: [
					{ words: "Import `./ui/uicontext/app-setup/webmcp.ts` first in your entry, then your stylesheet." },
				] },
				{ title: "Your own root", blocks: [
					{ words: "Keep your root component and add the gate where the app starts. Your session routes go in `authPathsLayer`, or in `createApp`'s `auth.paths`." },
					{ code: ownRoot, label: "a root with the auth gate" },
				] },
			] },
		] },
		{ id: "monorepo", title: "Install into a monorepo", blocks: [
			{ words: "Run the CLI with `--cwd` set to the app's package. Files land beside that package's `components.json`. Items import each other by relative path, so your aliases don't affect them." },
			{ code: monorepoTree, label: "the workspace's files", lang: "text" },
			{ steps: [
				{ title: "Pin versions once, at the root", blocks: [
					{ words: "Put the overrides and a version catalog in the root `package.json`. Each package then takes `catalog:` versions." },
					{ code: workspaceRoot, label: "the root package.json", lang: "json" },
					{ code: workspaceApp, label: "apps/web/package.json", lang: "json" },
				] },
				{ title: "Mark the app's package", blocks: [
					{ words: "Add `components.json` to `apps/web`. Its aliases can be anything your tools use. The CLI won't read the file without `style` and `tailwind`; UiContext ignores them." },
					{ code: componentsJson, label: "apps/web/components.json", lang: "json" },
				] },
				{ title: "Install into the package", blocks: [
					{ command: "npx shadcn@latest add --cwd apps/web https://uicontext.com/r/app-setup.json https://uicontext.com/r/app-bootstrap.json", label: "Copy the workspace install command" },
				] },
			] },
		] },
		{ id: "phone", title: "Start a phone app", blocks: [
			{ words: "Pieces with a native view run in an Expo app on iOS and Android, without React. A native view takes the browser view's props, less what only a browser has, and draws the same tokens; a stateful piece shares its Model and update too. Its page shows a Native install line, and so does a template's or block's with phone screens." },
			{ steps: [
				{ title: "Create an Expo app", blocks: [
					{ command: "npx create-expo-app@latest my-app --template blank-typescript", label: "Copy the Expo create command" },
					{ command: "cd my-app", label: "Copy the cd command for the Expo app" },
					{ words: "Add a development build. Some views need native code that Expo Go doesn't have." },
					{ command: "npx expo install expo-dev-client", label: "Copy the dev client command" },
				] },
				{ title: "Add the native setup", blocks: [
					{ words: "This installs the Metro config, an entry that mounts without React, TypeScript settings and a first screen." },
					{ command: "npx shadcn@latest add https://uicontext.com/r/native-setup.json", label: "Copy the native setup command" },
					{ words: "Point the app at the new entry and remove the template's React files:" },
					{ command: "npm pkg set main=index.js && rm App.tsx index.ts", label: "Copy the entry command" },
				] },
				{ title: "Add pieces", blocks: [
					{ words: "A native view installs by its name and `-native`. Tab Bar, which only a phone has, is `tab-bar-native`." },
					{ command: "npx shadcn@latest add https://uicontext.com/r/button-native.json https://uicontext.com/r/inbox-native.json", label: "Copy the native pieces command" },
				] },
				{ title: "Check and run it", blocks: [
					{ command: "npx tsc -p tsconfig.uicontext.json", label: "Copy the typecheck command" },
					{ command: "npx expo run:ios", label: "Copy the run command" },
				] },
			] },
		] },
		{ id: "pin-a-revision", title: "Pin a revision", blocks: [
			{ words: "Installs from uicontext.com come from the newest commit that passed every check. To install an item as it was at one commit, use its GitHub name with `#` and the full SHA: `checkfu/uicontext/app-shell#<sha>`. Record what you installed in `uicontext.lock.json` so updates show up as diffs." },
			{ links: [{ href: "/docs/updating", label: "Updating" }] },
		] },
		{ id: "full-registry", title: "Install everything", blocks: [
			{ words: "Every component, theme and helper at once." },
			{ install: "all" },
			{ links: [{ href: "/docs/app", label: "Start an app" }] },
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

export const updating: Guide = {
	path: "/docs/updating",
	title: "Updating",
	description: "Record the commit each item came from. To update, install a newer commit and read the diff.",
	trail: [{ href: "/docs", label: "Docs" }, { label: "Updating" }],
	sections: [
		{ id: "lock", title: "Record what you installed", blocks: [
			{ words: "The app setup installs `scripts/uicontext-lock.ts`. After an install, record the items and the commit you installed them from. Commit `uicontext.lock.json` with the files." },
			{ words: "An install from uicontext.com comes from the newest commit that passed every check. This prints its full SHA:" },
			{ command: "curl -s https://uicontext.com/r/commit.txt", label: "Copy the command that prints the installed commit" },
			{ command: "node scripts/uicontext-lock.ts record <sha> app-setup app-bootstrap app-shell", label: "Copy the record command" },
			{ code: lockExample, label: "uicontext.lock.json", lang: "json" },
			{ words: "The lock holds a hash of each file as installed, so it can tell which files you have edited since." },
		] },
		{ id: "update", title: "Update an item", blocks: [{ steps: [
			{ title: "See what you changed", blocks: [
				{ words: "Start from a clean working tree. `status` lists the installed files you edited. Keep those edits through the update." },
				{ command: "node scripts/uicontext-lock.ts status", label: "Copy the status command" },
				{ code: statusExample, label: "the status output", lang: "text" },
			] },
			{ title: "Install the newer commit", blocks: [
				{ words: "`--overwrite` replaces the item's files, and the files it imports, with that commit's. Use a full SHA, such as the one `commit.txt` prints: the CLI doesn't take a short one." },
				{ command: "npx shadcn@latest add checkfu/uicontext/app-shell#<sha> --overwrite", label: "Copy the update command" },
			] },
			{ title: "Read the diff", blocks: [
				{ words: "Review the changes, put back your own edits, and run your typecheck and tests." },
				{ command: "git diff", label: "Copy the diff command" },
			] },
			{ title: "Record the new commit", blocks: [
				{ command: "node scripts/uicontext-lock.ts record <sha> app-shell", label: "Copy the record command" },
				{ words: "Commit the lock with the update. The lock's diff then shows which items moved and from which commit." },
			] },
		] }] },
	],
}

const guidePage = (path: string) => {
	const page = itemGuidePages.find((candidate) => candidate.path === path)!
	return { path, title: page.title, description: page.description, trail: [{ href: "/docs", label: "Docs" }, { label: page.label }] }
}

export const appGuide: Guide = {
	...guidePage("/docs/app"),
	sections: [
		{ id: "start", title: "How it fits", blocks: [
			{ words: "Give `createApp` your routes and what each one shows. Sign-in is off until you turn it on, and the shell is yours to pass. The Installation guide builds a new app with it, one file at a time." },
			{ links: [{ href: "/docs/installation#new-app", label: "Start a new app" }] },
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
