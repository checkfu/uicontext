import { Command, Component, Head, Mount, Route, Router, UiSchema } from "@effect/ui"
import type { View } from "@effect/ui"
import { Html, HtmlHead } from "@effect/ui/html"
import { Effect, Queue, Schema, Stream } from "effect"
import { AiInterfaces, aiInterfaceLinks } from "./AiInterfaces.ts"
import { BlocksCatalog, blockOf, blocksHref, starterOf } from "./BlockCatalog.ts"
import { Catalog } from "./Catalog.ts"
import { componentIndex, componentOf, previewOf } from "./components.ts"
import { ComponentDocument, DocsLayout, DocsNav, Intro, Installation, aiInterfacesHref, componentLinks, installationLinks, preloadComponentDocument } from "./Docs.ts"
import { Icon } from "./icons.ts"
import { absolute, ogImage, pageAt, repository, siteDescription, siteName, siteUrl } from "./pages.ts"
import { preloadPreview } from "./Preview.ts"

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

/**
 * Loads the code-split modules the page at `route` renders. Hydration adopts a lazy component's
 * server nodes only when its module is already loaded; otherwise it shows the fallback until the
 * module arrives. The browser entry waits for this before it hydrates.
 */
export const preloadRoute = async (route: typeof SiteRoute.Type): Promise<void> => {
	if (route._tag === "Component") {
		const item = componentOf(route.params.slug)
		if (item !== undefined) await Promise.all([preloadPreview(previewOf(item.slug)), preloadComponentDocument(item.slug)])
		return
	}
	if (route._tag !== "Block" && route._tag !== "BlockPreview") return
	const detail = route._tag === "Block"
	const starter = starterOf(route.params.slug)
	const block = blockOf(route.params.slug)
	if (starter !== undefined) {
		await Promise.all([(detail ? StarterDetail : StandaloneStarter).preload(), import("./Starters.ts").then((module) => module.preloadDemo(starter.slug))])
	} else if (block !== undefined) {
		await Promise.all([(detail ? Blocks : StandaloneBlock).preload(), import("./Blocks.ts").then((module) => module.preloadBlockDemo(block.slug))])
	}
}

const Appearance = Schema.Literals(["light", "dark"])
type Appearance = typeof Appearance.Type
const Message = UiSchema.TaggedEnum({
	ChangedRoute: { route: SiteRoute }, ToggledAppearance: {}, ClickedMenu: {}, ToggledMenu: { open: Schema.Boolean }, ClickedMenuLink: {},
})
export const appearanceKey = "uicontext-appearance"

// The reader's appearance lives on `<html data-appearance>`, which the head script in index.html
// sets before the first paint. The page's markup doesn't depend on it: CSS picks the colors, the
// toggle's icon and label, and the preview images, so the server's HTML hydrates as it is.
const ToggleAppearance = Command.make("uicontext/ToggleAppearance", {}, () =>
	Effect.sync(() => {
		const root = document.documentElement
		const value: Appearance = root.dataset["appearance"] === "dark" ? "light" : "dark"
		root.dataset["appearance"] = value
		try { localStorage.setItem(appearanceKey, value) } catch { /* Appearance still applies to this tab. */ }
	}),
)

const github = repository

/** A click on a link inside the menu sheet closes it: the reader is going somewhere. */
const CloseOnLink = Mount.makeStream("Site.CloseOnLink", {}, (node: HTMLElement) =>
	Stream.callback<null>((queue) =>
		Effect.acquireRelease(
			Effect.sync(() => {
				const click = (event: MouseEvent) => {
					if (event.composedPath().some((target) => (target as Partial<HTMLAnchorElement>).tagName === "A")) Queue.offerUnsafe(queue, null)
				}
				node.addEventListener("click", click)
				return () => node.removeEventListener("click", click)
			}),
			(cleanup) => Effect.sync(cleanup),
		),
	).pipe(Stream.map(() => Message.ClickedMenuLink())),
)

const site = { "@type": "WebSite", "@id": `${siteUrl}/#website`, name: siteName, url: `${siteUrl}/`, description: siteDescription }
const source = {
	"@type": "SoftwareSourceCode",
	"@id": `${siteUrl}/#source`,
	name: siteName,
	description: siteDescription,
	codeRepository: repository,
	license: "https://opensource.org/licenses/MIT",
	programmingLanguage: "TypeScript",
	runtimePlatform: "Effect UI",
}

/** Title, description, canonical, social cards and structured data for the page at `route`. */
const pageHead = (route: typeof SiteRoute.Type) => {
	const page = pageAt(SiteRoute.printPath(route))
	const title = page.kind === "home" ? page.title : `${page.title} · ${siteName}`
	const url = absolute(page.path)
	const image = absolute(ogImage.path)
	const graph: Array<object> = [site, source]
	if (page.kind === "component" || page.kind === "block") {
		graph.push({
			"@type": "SoftwareSourceCode",
			"@id": `${url}#source`,
			name: page.crumbs.at(-1)?.name ?? page.title,
			description: page.description,
			url,
			codeRepository: repository,
			license: "https://opensource.org/licenses/MIT",
			programmingLanguage: "TypeScript",
			isPartOf: { "@id": `${siteUrl}/#source` },
		})
	}
	if (page.crumbs.length > 0) {
		graph.push({
			"@type": "BreadcrumbList",
			itemListElement: page.crumbs.map((crumb, index) => ({
				"@type": "ListItem", position: index + 1, name: crumb.name, item: absolute(crumb.path),
			})),
		})
	}
	return [
		Head.title(title),
		HtmlHead.lang("en"),
		HtmlHead.meta({ name: "description", content: page.description }),
		HtmlHead.meta({ name: "robots", content: page.index ? "index, follow" : "noindex, follow" }),
		page.kind === "not-found" ? null : HtmlHead.link({ rel: "canonical", href: url }),
		HtmlHead.meta({ property: "og:type", content: page.kind === "home" ? "website" : "article" }),
		HtmlHead.meta({ property: "og:site_name", content: siteName }),
		HtmlHead.meta({ property: "og:title", content: title }),
		HtmlHead.meta({ property: "og:description", content: page.description }),
		page.kind === "not-found" ? null : HtmlHead.meta({ property: "og:url", content: url }),
		HtmlHead.meta({ property: "og:image", content: image }),
		HtmlHead.meta({ property: "og:image:width", content: String(ogImage.width) }),
		HtmlHead.meta({ property: "og:image:height", content: String(ogImage.height) }),
		HtmlHead.meta({ property: "og:image:alt", content: ogImage.alt }),
		HtmlHead.meta({ name: "twitter:card", content: "summary_large_image" }),
		HtmlHead.meta({ name: "twitter:title", content: title }),
		HtmlHead.meta({ name: "twitter:description", content: page.description }),
		HtmlHead.meta({ name: "twitter:image", content: image }),
		HtmlHead.jsonLd({ "@context": "https://schema.org", "@graph": graph }, { key: "page" }),
	].filter((entry) => entry !== null)
}

export const Site = Html.component({
	name: "Site",
	props: Schema.Struct({ route: SiteRoute }),
	model: Schema.Struct({ route: SiteRoute, menu: Schema.Boolean }),
	message: Message,
	restore: false,
}).make({
	init: ({ props }) => ({ route: props.route, menu: false }),
	subscriptions: ({ model }) => [
		Router.subscription(SiteRoute, model.route, (route) => Message.ChangedRoute({ route })),
	],
	update: {
		ChangedRoute: ($, { route }) => $.evolve({ route, menu: false }),
		ClickedMenu: ($) => $.evolve({ menu: (open) => !open }),
		ToggledMenu: ($, { open }) => $.evolve({ menu: open }),
		ClickedMenuLink: ($) => $.evolve({ menu: false }),
		ToggledAppearance: ($) => $.run(ToggleAppearance.make().pipe(Command.asNoop)),
	},
	head: ({ model: { route } }) => pageHead(route),
	view: (h, { route, menu }): View.Content<typeof Message.Type> => {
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
				case "Component": if (item !== undefined) return DocsLayout(h, current, [ComponentDocument(h, item)], componentLinks(item.slug))
					break
				case "Blocks": return BlocksCatalog(h)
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
		const docsActive = route._tag === "Home" || route._tag === "Docs" || route._tag === "Installation" || route._tag === "AiInterfaces"
		const componentsActive = route._tag === "Components" || route._tag === "Component"
		const blocksActive = route._tag === "Blocks" || route._tag === "Block" || route._tag === "BlockPreview"
		const mainLinks = () => [
			h.a.key("docs").attrs({ href: "/docs", "aria-current": docsActive ? "page" : undefined }).children("Docs"),
			h.a.key("components").attrs({ href: componentIndex, "aria-current": componentsActive ? "page" : undefined }).children("Components"),
			h.a.key("blocks").attrs({ href: blocksHref, "aria-current": blocksActive ? "page" : undefined }).children("Blocks"),
		]
		return h.div.attr("class", "site").children(
			h.a.attrs({ href: "#main", class: "skip-link" }).children("Skip to content"),
			// On phones the header keeps the brand and icons; the sections and every docs page sit in this
			// sheet (a native popover: light dismiss, Escape, the top layer). Following a link closes it.
			h.div
				.attrs({ id: "site-menu", class: "site-menu", role: "dialog", "aria-label": "Menu" })
				.popover("auto", menu)
				.on("toggle", ({ open }) => Message.ToggledMenu({ open }))
				.children(
					h.div.attr("class", "site-menu-head").children(
						h.span.attr("class", "site-menu-title").children("Menu"),
						h.button.attrs({ type: "button", class: "site-icon-action", "aria-label": "Close menu" })
							.on("click", Message.ToggledMenu({ open: false }))
							.children(Icon(h, "close", 18)),
					),
					h.div.attr("class", "site-menu-body").onMount(CloseOnLink({})).children(
						h.nav.attrs({ "aria-label": "Sections", class: "site-menu-sections" }).children(
							mainLinks(),
							h.a.key("github").attrs({ href: github }).children("GitHub", Icon(h, "diagonal", 13)),
						),
						DocsNav(h, current),
					),
				),
			h.header.attr("class", "site-header").children(
				h.div.attr("class", "site-header-inner").children(
					h.a.attrs({ href: "/", class: "site-brand" }).children(h.span.attrs({ class: "wordmark-icon", "aria-hidden": "true" }), "UiContext"),
					h.nav.attrs({ "aria-label": "Main navigation", class: "site-nav" }).children(mainLinks()),
					h.div.attr("class", "site-utilities").children(
						h.a.attrs({ href: `${componentIndex}#component-search`, class: "site-icon-action", "aria-label": "Search components" }).children(Icon(h, "search", 17)),
						h.a.attrs({ href: github, class: "github-link" }).children("GitHub", Icon(h, "diagonal", 13)),
						h.button.attrs({ type: "button", class: "appearance-toggle" }).on("click", Message.ToggledAppearance()).children(
							h.span.attr("class", "when-light").children(Icon(h, "moon"), h.span.attr("class", "visually-hidden").children("Switch to dark mode")),
							h.span.attr("class", "when-dark").children(Icon(h, "sun"), h.span.attr("class", "visually-hidden").children("Switch to light mode")),
						),
						h.button.attrs({
							type: "button", class: "site-icon-action site-menu-button", "aria-label": "Open menu",
							"aria-controls": "site-menu", "aria-expanded": menu ? "true" : "false",
						}).on("click", Message.ClickedMenu()).children(Icon(h, "menu", 18)),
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
