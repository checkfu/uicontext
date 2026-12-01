import { Command, Component, Head, Route, Router, UiSchema } from "@effect/ui"
import type { View } from "@effect/ui"
import { Html } from "@effect/ui/html"
import { Effect, Schema } from "effect"
import { sx } from "../../src/Sx.ts"
import { scheme } from "../../src/themes.stylex.ts"
import { AiInterfaces, aiInterfaceLinks } from "./AiInterfaces.ts"
import { BlocksCatalog, blockOf, blocksHref, starterOf } from "./BlockCatalog.ts"
import { Catalog } from "./Catalog.ts"
import { componentIndex, componentOf } from "./components.ts"
import { ComponentDocument, DocsLayout, Intro, Installation, aiInterfacesHref, componentLinks, installationLinks } from "./Docs.ts"
import { Icon } from "./icons.ts"

const Blocks = Component.lazy("Blocks", () => import("./Blocks.ts").then((module) => module.Blocks))
const StarterDetail = Component.lazy("StarterDetail", () => import("./Starters.ts").then((module) => module.StarterDetail))
const StandaloneBlock = Component.lazy("StandaloneBlock", () => import("./Blocks.ts").then((module) => module.StandaloneBlock))
const StandaloneStarter = Component.lazy("StandaloneStarter", () => import("./Starters.ts").then((module) => module.StandaloneStarter))

export const SiteRoute = Route.union({
	Home: Route.make("/"),
	Docs: Route.make("/docs"),
	Installation: Route.make("/docs/installation"),
	AiInterfaces: Route.make(aiInterfacesHref),
	Components: Route.make("/docs/components"),
	Component: Route.make("/docs/components/:slug", { params: { slug: Schema.String } }),
	Blocks: Route.make("/blocks"),
	Block: Route.make("/blocks/:slug", { params: { slug: Schema.String } }),
	BlockPreview: Route.make("/blocks/:slug/preview", { params: { slug: Schema.String } }),
	NotFound: Route.make("/*"),
})
const Appearance = Schema.Literals(["light", "dark"])
type Appearance = typeof Appearance.Type
const Message = UiSchema.TaggedEnum({ ChangedRoute: { route: SiteRoute }, ToggledAppearance: {} })
export const appearanceKey = "uicontext-appearance"

const ApplyAppearance = Command.make("uicontext/ApplyAppearance", { args: { value: Appearance } }, ({ value }) =>
	Effect.sync(() => {
		document.documentElement.dataset["appearance"] = value
		try { localStorage.setItem(appearanceKey, value) } catch { /* Appearance still applies to this tab. */ }
	}),
)

const github = "https://github.com/checkfu/uicontext"

const pageTitle = (route: typeof SiteRoute.Type) => {
	switch (route._tag) {
		case "Component": return componentOf(route.params.slug)?.title ?? "Page not found"
		case "Block":
		case "BlockPreview": return starterOf(route.params.slug)?.title ?? blockOf(route.params.slug)?.title ?? "Page not found"
		case "Docs": return "Introduction"
		case "AiInterfaces": return "AI interfaces"
		case "NotFound": return "Page not found"
		default: return route._tag
	}
}

export const Site = Html.component({
	name: "Site",
	props: Schema.Struct({ route: SiteRoute, appearance: Appearance }),
	model: Schema.Struct({ route: SiteRoute, appearance: Appearance }),
	message: Message,
	restore: false,
}).make({
	init: ({ props }) => props,
	subscriptions: ({ model }) => [
		Router.subscription(SiteRoute, model.route, (route) => Message.ChangedRoute({ route })),
	],
	update: {
		ChangedRoute: ($, { route }) => $.evolve({ route }),
		ToggledAppearance: ($) => {
			const value = $.model.appearance === "light" ? "dark" : "light"
			return $.evolve({ appearance: value }).run(ApplyAppearance.make({ value }).pipe(Command.asNoop))
		},
	},
	head: ({ model: { route } }) => [
		Head.title(route._tag === "Home"
			? "UiContext — Components for Effect UI"
			: `${pageTitle(route)} · UiContext`),
	],
	view: (h, { route, appearance }): View.Content<typeof Message.Type> => {
		const current = SiteRoute.printPath(route)
		const item = route._tag === "Component" ? componentOf(route.params.slug) : undefined
		const starter = route._tag === "Block" || route._tag === "BlockPreview" ? starterOf(route.params.slug) : undefined
		const block = route._tag === "Block" || route._tag === "BlockPreview" ? blockOf(route.params.slug) : undefined
		const fallback = (result: { readonly _tag: string }) => h.p.attrs({ role: "status", class: "preview-wait" }).children(
			result._tag === "Failure" ? "Couldn’t load this block. Reload to retry." : "Loading block…",
		)
		const content = (): View.Content<typeof Message.Type> => {
			switch (route._tag) {
				case "Home":
				case "Docs": return DocsLayout(h, "/docs", [Intro(h)], [["how-it-works", "How it works"], ["what-you-get", "What’s in the registry"]])
				case "Installation": return DocsLayout(h, current, [Installation(h)], installationLinks)
				case "AiInterfaces": return DocsLayout(h, current, [AiInterfaces(h)], aiInterfaceLinks)
				case "Components": return DocsLayout(h, current, [Catalog(h, { props: {} })])
				case "Component": if (item !== undefined) return DocsLayout(h, current, [ComponentDocument(h, item, appearance)], componentLinks(item.slug))
					break
				case "Blocks": return BlocksCatalog(h, appearance)
				case "Block":
					if (starter !== undefined) return StarterDetail(h, { key: starter.slug, props: { slug: starter.slug }, fallback })
					if (block !== undefined) return Blocks(h, { key: block.slug, props: { slug: block.slug }, fallback })
					break
				case "BlockPreview":
					if (starter !== undefined) return StandaloneStarter(h, { key: starter.slug, props: { slug: starter.slug }, fallback })
					if (block !== undefined) return StandaloneBlock(h, { key: block.slug, props: { slug: block.slug }, fallback })
					break
			}
			return h.div.attr("class", "not-found").children(h.h1.children("Page not found"), h.a.attr("href", componentIndex).children("Browse components"))
		}
		const themed = sx(scheme[appearance])
		return h.div.attrs({ ...themed, class: `site ${themed.class ?? ""}` }).children(
			h.a.attrs({ href: "#main", class: "skip-link" }).children("Skip to content"),
			h.header.attr("class", "site-header").children(
				h.div.attr("class", "site-header-inner").children(
					h.a.attrs({ href: "/", class: "site-brand" }).children(h.span.attrs({ class: "wordmark-icon", "aria-hidden": "true" }), "UiContext"),
					h.nav.attrs({ "aria-label": "Main navigation", class: "site-nav" }).children(
						h.a.attrs({ href: "/docs", "aria-current": route._tag === "Home" || route._tag === "Docs" || route._tag === "Installation" || route._tag === "AiInterfaces" ? "page" : undefined }).children("Docs"),
						h.a.attrs({ href: componentIndex, "aria-current": route._tag === "Components" || route._tag === "Component" ? "page" : undefined }).children("Components"),
						h.a.attrs({ href: blocksHref, "aria-current": route._tag === "Blocks" || route._tag === "Block" || route._tag === "BlockPreview" ? "page" : undefined }).children("Blocks"),
					),
					h.div.attr("class", "site-utilities").children(
						h.a.attrs({ href: `${componentIndex}#component-search`, class: "site-icon-action", "aria-label": "Search components" }).children(Icon(h, "search", 17)),
						h.a.attrs({ href: github, class: "github-link" }).children("GitHub", Icon(h, "diagonal", 13)),
						h.button.attrs({ type: "button", class: "appearance-toggle", "aria-label": appearance === "light" ? "Switch to dark mode" : "Switch to light mode" })
							.on("click", Message.ToggledAppearance()).children(Icon(h, appearance === "light" ? "moon" : "sun")),
					),
				),
			),
			h.main.attrs({ id: "main", tabindex: "-1" }).children(content()),
			h.footer.attr("class", "site-footer").children(
				h.a.attr("href", "/").children("UiContext"),
				h.a.attr("href", `${github}/blob/main/LICENSE`).children("MIT"),
			),
		)
	},
})
