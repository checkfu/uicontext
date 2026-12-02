import type { View } from "@effect/ui"
import type { Html } from "@effect/ui/html"
import { componentHref, sourceHref } from "./components.ts"
import { Code, CommandBlock, DocHeader, pageNeighbors, Section } from "./Docs.ts"
import { Icon } from "./icons.ts"
import { InstallBlock } from "./Install.ts"

// The Installation and Updating guides: exact commands, the files they make, and the code to write,
// one short step at a time.

const effectUi = "https://pkg.pr.new/Effect-TS/ui/@effect/ui@9d672ab"

/** One numbered step: a title, a sentence or two, then commands and code. */
const Step = <M>(h: Html.H<M>, title: string, children: View.Children<M, never>): View.Content<M> =>
	h.li.key(title).children(h.h3.children(title), ...children)

/** A sentence with `code` spans, written as one string. */
const Words = <M>(h: Html.H<M>, text: string): View.Content<M> =>
	h.p.children(text.split(/(`[^`]+`)/u).map((part) => (part.startsWith("`") ? h.code.children(part.slice(1, -1)) : part)))

const overrides = `{
  "overrides": {
    "@effect/ui": "${effectUi}",
    "effect": "4.1.7"
  }
}`

const tsconfig = `{
  "extends": "./tsconfig.uicontext.json",
  "include": ["src"]
}`

const routes = `import { Route } from "@effect/ui"
import { Schema } from "effect"

export const AppRoute = Route.union({
  Home: Route.make("/"),
  Claim: Route.make("/claim", { search: { code: Schema.optional(Schema.String) } }),
  Join: Route.make("/join/:id", {
    params: { id: Schema.String },
    search: { code: Schema.optional(Schema.String) },
  }),
  NotFound: Route.make("/*"),
})`

const appModule = `import { createApp } from "./ui/uicontext/components/app/createApp.ts"
import { AppShell } from "./ui/uicontext/components/kit/AppShell.ts"
import { AppRoute } from "./routes.ts"

export const app = createApp({
  routes: AppRoute,
  page: (h, { route, me }) =>
    AppRoute.match(route, {
      Home: () => h.h1.children(\`Hello, \${me.name}\`),
      Claim: () => h.h1.children("Welcome"),
      Join: () => h.h1.children("Welcome"),
      NotFound: () => h.h1.children("Page not found"),
    }),
  shell: (h, { page }) =>
    AppShell(h, {
      props: { label: "Workspace" },
      onEmit: () => undefined,
      slots: { sidebar: h.nav.children(h.a.attr("href", "/").children("Home")), main: page },
    }),
})`

const entry = `import "./ui/uicontext/app-setup/webmcp.ts"
import "./base.css"
import { app } from "./app.ts"

app.run()`

const html = `<div id="app"></div>
<script type="module" src="/src/entry.ts"></script>`

const newAppTree = `my-app/
├─ index.html
├─ package.json            overrides for @effect/ui and effect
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
         └─ kit/AppShell.ts`

const firstComponent = `import { FormField, Input } from "./ui/uicontext/components/FormControls.ts"

Home: () =>
  FormField(h, { id: "project", label: "Project name" }, (attrs) =>
    Input(h).attrs({ ...attrs, name: "project", required: "" }),
  ),`

const viteMerge = `import stylex from "@stylexjs/unplugin"

export default defineConfig({
  plugins: [
    stylex.vite({ devMode: "full", useCSSLayers: true, lightningcssOptions: { targets: {} } }),
    // your other plugins
  ],
})`

const ownRoot = `import { Me, SignOut, authPathsLayer } from "./ui/uicontext/components/kit/Session.ts"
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
      "@effect/ui": "${effectUi}",
      "effect": "4.1.7",
      "@stylexjs/stylex": "0.19.2",
      "@stylexjs/unplugin": "0.19.2",
      "vite": "8.3.8"
    }
  },
  "overrides": {
    "@effect/ui": "${effectUi}",
    "effect": "4.1.7"
  }
}`

const workspaceApp = `{
  "name": "@acme/web",
  "dependencies": {
    "@effect/ui": "catalog:",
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
  "tsx": true,
  "rsc": false,
  "aliases": {
    "components": "@/components",
    "ui": "@/components/ui",
    "lib": "@/lib",
    "utils": "@/lib/utils",
    "hooks": "@/hooks"
  }
}`

export function Installation<M>(h: Html.H<M>): View.Content<M> {
	const [previous, next] = pageNeighbors("/docs/installation")
	return h.article.attrs({ class: "doc-page", "data-copy-page": "" }).children(
		DocHeader(h, {
			trail: [{ href: "/docs", label: "Docs" }, { label: "Installation" }],
			title: "Installation",
			description: "Start a new app, add UiContext to an existing one, or install into one package of a monorepo.",
			previous,
			next,
		}),
		Section(h, "new-app", "Start a new app", [
			h.ol.attr("class", "doc-steps").children(
				Step(h, "Create a Vite app", [
					CommandBlock(h, "npm create vite@latest my-app -- --template vanilla-ts", "Copy the create command"),
					CommandBlock(h, "cd my-app", "Copy the cd command"),
				]),
				Step(h, "Pin Effect UI", [
					Words(h, "Add these `overrides` to `package.json` so every item uses the same Effect UI build. Bun needs them before `add`."),
					Code(h, overrides, "the overrides", "json"),
				]),
				Step(h, "Add the app setup", [
					Words(h, "This installs `vite.config.ts` with StyleX, `src/base.css`, `tsconfig.uicontext.json`, the WebMCP polyfill for development and the lock script."),
					CommandBlock(h, "npx shadcn@latest add checkfu/uicontext/app-setup", "Copy the app setup command"),
					Words(h, "Then point `tsconfig.json` at the shared settings:"),
					Code(h, tsconfig, "tsconfig.json", "json"),
				]),
				Step(h, "Add the bootstrap and the shell", [
					CommandBlock(h, "npx shadcn@latest add checkfu/uicontext/app-bootstrap checkfu/uicontext/app-shell", "Copy the bootstrap command"),
				]),
				Step(h, "Write the routes, the app and the entry", [
					Words(h, "`src/routes.ts` lists the pages. `Claim` and `Join` open the owner's claim link and invitations."),
					Code(h, routes, "src/routes.ts"),
					Words(h, "`src/app.ts` says what each route shows and what frames it. Sign-in comes first, on `/api/auth/*`; move it with `auth: { paths: \"/auth\" }`, or pass `auth: false` until your server has those routes."),
					Code(h, appModule, "src/app.ts"),
					Words(h, "`src/entry.ts` starts it. Replace the template's `main.ts` with it in `index.html`:"),
					Code(h, entry, "src/entry.ts"),
					Code(h, html, "index.html", "html"),
				]),
				Step(h, "Run it", [
					CommandBlock(h, "npm run dev", "Copy the dev command"),
					Words(h, "Your app now has these files:"),
					Code(h, newAppTree, "the app's files", "text"),
				]),
				Step(h, "Add your first component", [
					InstallBlock(h, { key: "form-controls", props: { item: "form-controls" } }),
					Code(h, firstComponent, "the first component"),
				]),
			),
		]),
		Section(h, "existing-app", "Add to an existing app", [
			Words(h, "Install the setup without `--overwrite`. The CLI skips the files you already have, so merge these by hand:"),
			CommandBlock(h, "npx shadcn@latest add checkfu/uicontext/app-setup", "Copy the app setup command"),
			h.ol.attr("class", "doc-steps").children(
				Step(h, "Vite", [
					Words(h, "Add the StyleX plugin to your config. Keep `useCSSLayers` and the empty `targets`, which keep `light-dark()` colors as written."),
					Code(h, viteMerge, "the Vite plugin"),
				]),
				Step(h, "Base stylesheet", [
					Words(h, "Copy the `@layer priority1 { … }` reset and the `color-scheme` rules from `src/base.css` into your stylesheet. Rules outside that layer win over every component style."),
				]),
				Step(h, "TypeScript", [
					Words(h, "Extend `tsconfig.uicontext.json`, or set `strict`, `exactOptionalPropertyTypes`, `verbatimModuleSyntax` and `allowImportingTsExtensions`, with `ES2023` and `DOM` in `lib`."),
				]),
				Step(h, "Entry", [
					Words(h, "Import `./ui/uicontext/app-setup/webmcp.ts` first in your entry, then your stylesheet."),
				]),
				Step(h, "Your own root", [
					Words(h, "Keep your root component and add the gate where the app starts. Your session routes go in `authPathsLayer`, or in `createApp`'s `auth.paths`."),
					Code(h, ownRoot, "a root with the auth gate"),
				]),
			),
		]),
		Section(h, "monorepo", "Install into a monorepo", [
			Words(h, "Run the CLI with `--cwd` set to the app's package. Files land beside that package's `components.json`. Items import each other by relative path, so your aliases don't affect them."),
			Code(h, monorepoTree, "the workspace's files", "text"),
			h.ol.attr("class", "doc-steps").children(
				Step(h, "Pin versions once, at the root", [
					Words(h, "Put the overrides and a version catalog in the root `package.json`. Each package then takes `catalog:` versions."),
					Code(h, workspaceRoot, "the root package.json", "json"),
					Code(h, workspaceApp, "apps/web/package.json", "json"),
				]),
				Step(h, "Mark the app's package", [
					Words(h, "Add `components.json` to `apps/web`. Its aliases can be anything your tools use."),
					Code(h, componentsJson, "apps/web/components.json", "json"),
				]),
				Step(h, "Install into the package", [
					CommandBlock(h, "npx shadcn@latest add --cwd apps/web checkfu/uicontext/app-setup checkfu/uicontext/app-bootstrap", "Copy the workspace install command"),
				]),
			),
		]),
		Section(h, "pin-a-revision", "Pin a revision", [
			Words(h, "Add `#` and a commit SHA to an item to install it as it was at that commit, with every file it imports. Record what you installed in `uicontext.lock.json` so updates show up as diffs."),
			h.a.attr("href", "/docs/updating").children("Updating", Icon(h, "arrow", 13)),
		]),
		Section(h, "full-registry", "Install everything", [
			h.p.children("Every component, theme and helper at once."),
			InstallBlock(h, { key: "all", props: { item: "all" } }),
			h.a.attr("href", componentHref("app-bootstrap")).children("App Bootstrap API", Icon(h, "arrow", 13)),
		]),
	)
}

export const installationLinks = [
	["new-app", "Start a new app"],
	["existing-app", "Add to an existing app"],
	["monorepo", "Install into a monorepo"],
	["pin-a-revision", "Pin a revision"],
	["full-registry", "Install everything"],
] as const

const lockExample = `{
  "registry": "checkfu/uicontext",
  "items": {
    "app-shell": {
      "ref": "4464127",
      "files": {
        "src/ui/uicontext/components/kit/AppShell.ts": "sha256-…",
        "src/ui/uicontext/components/kit/appShell.stylex.ts": "sha256-…"
      }
    }
  }
}`

const statusExample = `app-shell @ 4464127
session @ 4464127

Changed since install (keep these edits when you update):
  edited  src/ui/uicontext/components/kit/AppShell.ts  (app-shell)`

export function Updating<M>(h: Html.H<M>): View.Content<M> {
	const [previous, next] = pageNeighbors("/docs/updating")
	return h.article.attrs({ class: "doc-page", "data-copy-page": "" }).children(
		DocHeader(h, {
			trail: [{ href: "/docs", label: "Docs" }, { label: "Updating" }],
			title: "Updating",
			description: "Record the commit each item came from. To update, install a newer commit and read the diff.",
			previous,
			next,
		}),
		Section(h, "lock", "Record what you installed", [
			Words(h, "The app setup installs `scripts/uicontext-lock.ts`. After an install, record the items and the commit you installed them from. Commit `uicontext.lock.json` with the files."),
			CommandBlock(h, "node scripts/uicontext-lock.ts record 4464127 app-setup app-bootstrap app-shell", "Copy the record command"),
			Code(h, lockExample, "uicontext.lock.json", "json"),
			Words(h, "The lock holds a hash of each file as installed, so it can tell which files you have edited since."),
		]),
		Section(h, "update", "Update an item", [
			h.ol.attr("class", "doc-steps").children(
				Step(h, "See what you changed", [
					Words(h, "Start from a clean working tree. `status` lists the installed files you edited: keep those edits through the update."),
					CommandBlock(h, "node scripts/uicontext-lock.ts status", "Copy the status command"),
					Code(h, statusExample, "the status output", "text"),
				]),
				Step(h, "Install the newer commit", [
					Words(h, "`--overwrite` replaces the item's files, and the files it imports, with that commit's."),
					CommandBlock(h, "npx shadcn@latest add checkfu/uicontext/app-shell#<sha> --overwrite", "Copy the update command"),
				]),
				Step(h, "Read the diff", [
					Words(h, "Review the changes, put back your own edits, and run your typecheck and tests."),
					CommandBlock(h, "git diff", "Copy the diff command"),
				]),
				Step(h, "Record the new commit", [
					CommandBlock(h, "node scripts/uicontext-lock.ts record <sha> app-shell", "Copy the record command"),
					Words(h, "Commit the lock with the update. The lock's diff then shows which items moved and from which commit."),
				]),
			),
		]),
		Section(h, "renames", "Renamed components and props", [
			Words(h, "The migration table lists each renamed component and prop, and what to use instead."),
			h.a.attr("href", sourceHref("docs/migration.md")).children("Migration table", Icon(h, "diagonal", 13)),
		]),
	)
}

export const updatingLinks = [
	["lock", "Record what you installed"],
	["update", "Update an item"],
	["renames", "Renamed components and props"],
] as const
