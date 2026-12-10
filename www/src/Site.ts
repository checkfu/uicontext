import { Command, Component, Head, Mount, Route, Router, UiSchema } from "effect/ui"
import type { View } from "effect/ui"
import { Html, HtmlHead } from "effect/ui/html"
import { Effect, Option, Queue, Schema, Stream } from "effect"
import { type CommandItem, CommandMenu } from "../../src/CommandMenu.ts"
import { blocks } from "../../scripts/blocks.ts"
import { starters } from "../../scripts/starters.ts"
import { AiInterfaces, aiInterfaceLinks } from "./AiInterfaces.ts"
import { BlocksCatalog, blockHref, blockOf, blocksHref, Fixture, starterOf } from "./BlockCatalog.ts"
import { Catalog } from "./Catalog.ts"
import { categories, componentHref, componentIndex, componentOf, itemGuides } from "./components.ts"
import {
	ComponentDocument, ComponentReference, DocsLayout, DocsNav, agentsHref, testingHref, aiInterfacesHref, componentLinks, docPages,
	nativeHref, preloadComponentDocument, qualityLinks,
} from "./Docs.ts"
import { AgentSetup, agentSetupLinks, Installation, installationLinks, Intro, introLinks, ItemGuide, itemGuideLinks, Testing, testingLinks, Updating, updatingLinks } from "./Installation.ts"
import { guides } from "./guides.ts"
import { Icon } from "./icons.ts"
import { pageKeys } from "./landing/keys.ts"
import { absolute, itemGuidePages, ogImage, pageAt, repository, siteDescription, siteName, siteUrl, twinPath } from "./pages.ts"
import { themeNames, themeValues } from "../../src/themeValues.ts"
import { only } from "../../src/Emit.ts"
import * as stylex from "@stylexjs/stylex"
import { sx, visuallyHidden } from "../../src/Sx.ts"
import { waitAttrs } from "./stage.ts"
import { PreviewSkeleton } from "./PreviewSkeleton.ts"
import { pill } from "./controls.ts"
import { whenAppearance } from "./appearance.ts"
import { color, family, leading, motion, tracking, weight } from "../../src/tokens.stylex.ts"
import { tone } from "./site.stylex.ts"

// While the next page's code loads, a thin bar over the top edge says the click registered. It is
// fixed, so it moves nothing, and stays invisible for the first 150ms, so a quick navigation shows none.
const progressIn = stylex.keyframes({ from: { opacity: 0 } })
const progressSweep = stylex.keyframes({ from: { translate: "-100% 0" }, to: { translate: "250% 0" } })
const REDUCED = "@media (prefers-reduced-motion: reduce)"
const progress = stylex.create({
	root: {
		position: "fixed",
		insetInline: 0,
		top: 0,
		zIndex: 1000,
		height: 2,
		overflow: "hidden",
		pointerEvents: "none",
		scale: { default: null, ":dir(rtl)": "-1 1" },
		animationName: progressIn,
		animationDuration: motion.base,
		animationTimingFunction: motion.easeOut,
		animationDelay: motion.base,
		animationFillMode: "backwards",
	},
	// a still bar, faded in, instead of the sweep
	bar: {
		position: "absolute",
		top: 0,
		bottom: 0,
		insetInlineStart: 0,
		width: { default: "40%", [REDUCED]: "100%" },
		backgroundColor: color.fg,
		opacity: { default: 1, [REDUCED]: 0.35 },
		animationName: { default: progressSweep, [REDUCED]: "none" },
		animationDuration: "1.1s",
		animationTimingFunction: motion.easeInOut,
		animationIterationCount: "infinite",
	},
})

// The site wears the kit's own tokens.
const shell = stylex.create({
	site: {
		display: "flex",
		flexDirection: "column",
		minHeight: "100dvh",
		backgroundColor: color.panel,
		color: color.fg,
		fontFamily: family.sans,
		fontSize: "0.9375rem",
		lineHeight: leading.prose,
		fontFeatureSettings: '"cv11", "ss01"',
		// for the few global rules in base.css: focus rings, selection, the block preview frame
		"--ink": color.fg,
		"--line": color.line,
		"--focus": color.focusRing,
		"--ease": motion.ease,
		"--mono": family.mono,
	},
	main: { flex: 1, minWidth: 0, outline: "none" },
	// a full preview: the block or app alone, filling the window
	bareMain: { display: "flex", flexDirection: "column" },
	skipLink: {
		position: "fixed",
		zIndex: 5,
		top: "0.5rem",
		left: "0.75rem",
		translate: { default: "0 -200%", ":focus": "0" },
		paddingBlock: "0.55rem",
		paddingInline: "1rem",
		borderRadius: "0.5rem",
		backgroundColor: color.fg,
		color: color.panel,
	},
})

// the page for an address with nothing at it
const notFound = stylex.create({
	root: { display: "grid", justifyItems: "center", textAlign: "center", width: "min(100% - 2 * var(--gutter), var(--shell))", marginInline: "auto", gap: "1rem", paddingBlock: "6rem" },
	code: { color: color.muted, fontFamily: family.mono, fontSize: "0.875rem", fontWeight: weight.medium, lineHeight: "normal" },
	title: { fontSize: "2rem", lineHeight: leading.title, letterSpacing: tracking.display, fontWeight: weight.semibold },
	text: { color: color.muted },
})

const MEDIUM = "@media (max-width: 70rem)"
const PHONE = "@media (max-width: 48rem)"
const HOVER = "@media (hover: hover) and (pointer: fine)"
const COARSE = "@media (pointer: coarse)"
const column = { width: "min(100% - 2 * var(--gutter), var(--shell))", marginInline: "auto" } as const

const header = stylex.create({
	bar: {
		position: "sticky",
		top: 0,
		zIndex: 3,
		paddingTop: "var(--safe-top)",
		borderBottomWidth: 1,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
		// opaque: scrolled text never shows through the links
		backgroundColor: color.panel,
	},
	inner: { ...column, minHeight: "var(--header-height)", display: "flex", alignItems: "center", gap: { default: "1.75rem", [PHONE]: "0.75rem" } },
	brand: {
		display: "inline-flex",
		alignItems: "center",
		gap: "0.5rem",
		flexShrink: 0,
		fontSize: "0.9375rem",
		lineHeight: leading.solid,
		letterSpacing: tracking.display,
		fontWeight: weight.semibold,
		textDecoration: "none",
	},
	// two corner brackets: the top-left one, and the same turned to the bottom right
	mark: {
		position: "relative",
		display: "block",
		inlineSize: "1.125rem",
		blockSize: "1.125rem",
		color: color.fg,
		"::before": { content: '""', position: "absolute", top: 0, left: 0, width: "0.5625rem", height: "0.5625rem", borderStyle: "solid", borderColor: "currentColor", borderTopWidth: "1.75px", borderLeftWidth: "1.75px", borderRightWidth: 0, borderBottomWidth: 0 },
		"::after": { content: '""', position: "absolute", right: 0, bottom: 0, width: "0.5625rem", height: "0.5625rem", borderStyle: "solid", borderColor: "currentColor", borderTopWidth: "1.75px", borderLeftWidth: "1.75px", borderRightWidth: 0, borderBottomWidth: 0, rotate: "180deg" },
	},
	nav: { display: { default: "flex", [PHONE]: "none" }, alignItems: "center", gap: "0.25rem" },
	navLink: {
		paddingBlock: "0.375rem",
		paddingInline: "0.625rem",
		borderRadius: "0.5rem",
		textDecoration: "none",
		color: { default: color.muted, [HOVER]: { default: color.muted, ":hover": color.fg } },
		fontSize: "0.875rem",
		fontWeight: weight.medium,
		transitionProperty: "color, background-color",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
	},
	navCurrent: { color: color.fg },
	utilities: { marginInlineStart: "auto", display: "flex", alignItems: "center", gap: "0.25rem" },
	// the kit's command menu trigger; on a phone, just its glass
	search: {
		containerType: "inline-size",
		width: { default: "16.5rem", [MEDIUM]: "13rem", [PHONE]: "2.25rem" },
		marginInlineEnd: { default: "0.5rem", [PHONE]: 0 },
	},
	iconAction: {
		display: "grid",
		placeItems: "center",
		width: { default: "2.25rem", [COARSE]: "2.75rem" },
		height: { default: "2.25rem", [COARSE]: "2.75rem" },
		padding: 0,
		color: { default: color.muted, [HOVER]: { default: color.muted, ":hover": color.fg } },
		backgroundColor: { default: "transparent", [HOVER]: { default: "transparent", ":hover": color.hover } },
		borderWidth: 0,
		borderRadius: "0.5rem",
		cursor: "pointer",
		textDecoration: "none",
		scale: { default: null, ":active": motion.press },
		transitionProperty: "color, background-color, scale",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
	},
	github: { display: { default: "grid", [PHONE]: "none" } },
	menuButton: { display: { default: "none", [PHONE]: "grid" } },
})

// The phone menu: a sheet from the start edge (a native popover: light dismiss, Escape, the top layer).
const sheet = stylex.create({
	root: {
		position: "fixed",
		inset: "0 auto 0 0",
		width: "min(20rem, 86vw)",
		height: "100dvh",
		maxHeight: "none",
		margin: 0,
		paddingTop: "var(--safe-top)",
		paddingInlineStart: "env(safe-area-inset-left, 0px)",
		paddingInlineEnd: 0,
		paddingBottom: 0,
		borderWidth: 0,
		borderInlineEndWidth: 1,
		borderInlineEndStyle: "solid",
		borderInlineEndColor: color.line,
		backgroundColor: color.panel,
		color: color.fg,
		boxShadow: "0 24px 56px -12px rgb(0 0 0 / .28)",
		display: { default: "none", ":popover-open": "flex" },
		flexDirection: "column",
		// reduced motion: the sheet fades in place instead of sliding
		translate: { default: "-100% 0", ":popover-open": { default: "0 0", "@starting-style": "-100% 0" }, "@media (prefers-reduced-motion: reduce)": "0 0" },
		opacity: { default: 1, "@media (prefers-reduced-motion: reduce)": { default: 0, ":popover-open": { default: 1, "@starting-style": 0 } } },
		transitionProperty: "translate, opacity, overlay, display",
		transitionDuration: { default: motion.drawer, "@media (prefers-reduced-motion: reduce)": motion.enter },
		transitionTimingFunction: { default: motion.easeDrawer, "@media (prefers-reduced-motion: reduce)": motion.easeOut },
		transitionBehavior: "allow-discrete",
		"::backdrop": { backgroundColor: "rgb(0 0 0 / .4)" },
	},
	head: {
		display: "flex",
		alignItems: "center",
		justifyContent: "space-between",
		minHeight: "var(--header-height)",
		paddingInlineStart: "1.25rem",
		paddingInlineEnd: "0.75rem",
		borderBottomWidth: 1,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
	},
	title: { fontWeight: weight.semibold, fontSize: "0.9375rem", letterSpacing: tracking.title },
	body: {
		flex: 1,
		overflow: "auto",
		overscrollBehavior: "contain",
		paddingTop: "0.75rem",
		paddingInline: "0.75rem",
		paddingBottom: "calc(1.5rem + env(safe-area-inset-bottom))",
	},
	sections: {
		display: "grid",
		gap: "0.125rem",
		marginBlockEnd: "1.25rem",
		paddingBlockEnd: "0.75rem",
		borderBottomWidth: 1,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
	},
	link: {
		display: "flex",
		alignItems: "center",
		gap: "0.35rem",
		minHeight: "2.5rem",
		paddingInline: "0.625rem",
		borderRadius: "0.5rem",
		textDecoration: "none",
		fontWeight: weight.medium,
		fontSize: "0.9375rem",
		backgroundColor: { default: "transparent", [HOVER]: { default: "transparent", ":hover": color.selected } },
	},
	current: { backgroundColor: color.selected },
	external: { color: color.muted },
})

const footer = stylex.create({
	root: { marginTop: "clamp(4rem, 8vw, 6rem)", borderTopWidth: 1, borderTopStyle: "solid", borderTopColor: color.line, backgroundColor: color.panel },
	inner: {
		...column,
		paddingTop: "2.5rem",
		paddingBottom: "3rem",
		display: "grid",
		gridTemplateColumns: { default: "minmax(0, 1.2fr) minmax(0, 2fr)", [PHONE]: "minmax(0, 1fr)" },
		gap: "2rem",
	},
	brand: { display: "grid", gap: "0.75rem", alignContent: "start" },
	line: { maxWidth: "22rem", color: color.muted, fontSize: "0.8125rem", lineHeight: leading.prose },
	links: { display: "grid", gap: "1.5rem" },
	group: { display: "grid", gap: "0.5rem", alignContent: "start" },
	heading: { fontSize: "0.75rem", fontWeight: weight.medium, color: color.muted, marginBottom: "0.25rem" },
	link: {
		width: "fit-content",
		color: { default: tone.text, [HOVER]: { default: tone.text, ":hover": color.fg } },
		fontSize: "0.8125rem",
		textDecoration: "none",
		transitionProperty: "color",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
	},
})

// a full preview's box while its code loads: the window's height, as the app will fill it
const previewWait = stylex.create({ root: { display: "flex", flexDirection: "column", width: "100%", height: "100dvh" } })

const Blocks = Component.lazy("Blocks", () => import("./Blocks.ts").then((module) => module.Blocks))
const StarterDetail = Component.lazy("StarterDetail", () => import("./Starters.ts").then((module) => module.StarterDetail))
const StandaloneBlock = Component.lazy("StandaloneBlock", () => import("./Blocks.ts").then((module) => module.StandaloneBlock))
const StandaloneStarter = Component.lazy("StandaloneStarter", () => import("./Starters.ts").then((module) => module.StandaloneStarter))
const Landing = Component.lazy("Landing", () => import("./Landing.ts").then((module) => module.Landing))
const ThemeEditor = Component.lazy("ThemeEditor", () => import("./theme-editor/ThemeEditor.ts").then((module) => module.ThemeEditor))
const QualityPage = Component.lazy("QualityPage", () => import("./Quality.ts").then((module) => module.QualityPage))
const ThemesGallery = Component.lazy("ThemesGallery", () => import("./ThemePages.ts").then((module) => module.ThemesGallery))
const ThemePage = Component.lazy("ThemePage", () => import("./ThemePages.ts").then((module) => module.ThemePage))

export const SiteRoute = Route.union({
	Home: Route.make("/"),
	Docs: Route.make("/docs"),
	Installation: Route.make("/docs/installation"),
	Updating: Route.make("/docs/updating"),
	AiInterfaces: Route.make(aiInterfacesHref),
	Agents: Route.make(agentsHref),
	Testing: Route.make(testingHref),
	Quality: Route.make("/quality"),
	Components: Route.make("/docs/components"),
	Component: Route.make("/docs/components/:slug", { params: { slug: Schema.String } }),
	Blocks: Route.make("/blocks"),
	Block: Route.make("/blocks/:slug", { params: { slug: Schema.String } }),
	/** `?fixture=` starts a template on a sample of its own in development; declared, a link ending in a slash keeps it through the redirect */
	BlockPreview: Route.make("/blocks/:slug/preview", { params: { slug: Schema.String }, search: { fixture: Schema.optional(Schema.String) } }),
	/** a template's full preview on its stress case or an empty workspace: `/blocks/email/preview/worst` */
	BlockPreviewFixture: Route.make("/blocks/:slug/preview/:fixture", { params: { slug: Schema.String, fixture: Fixture } }),
	/** a screen inside a template's full preview, where the links of an embedded template lead: `/blocks/email/preview/mail/inbox/42` */
	BlockPreviewAt: Route.make("/blocks/:slug/preview/*", { params: { slug: Schema.String }, search: { fixture: Schema.optional(Schema.String) } }),
	/** `?theme=` is a theme editor link from before the gallery, and opens the editor */
	Themes: Route.make("/themes", { search: { theme: Schema.optional(Schema.String) } }),
	ThemeEditor: Route.make("/themes/editor"),
	Theme: Route.make("/themes/:name", { params: { name: Schema.String } }),
	/** a guide that took over an item's page: `/docs/localization` */
	ItemGuide: Route.make("/docs/:guide", { params: { guide: Schema.String } }),
	NotFound: Route.make("/*"),
})

/**
 * Loads the code-split modules the page at `route` renders. Hydration adopts a lazy component's
 * server nodes only when its module is already loaded; otherwise it shows the fallback until the
 * module arrives. The browser entry waits for this before it hydrates.
 */
const codeSplit = new Set<string>(["Home", "ThemeEditor", "Themes", "Theme", "Quality", "ItemGuide", "Component", "Block", "BlockPreview", "BlockPreviewFixture", "BlockPreviewAt"])

/** Whether the page at `route` has code-split modules to load first; the guides render at once. */
export const loadsCode = (route: typeof SiteRoute.Type) => codeSplit.has(route._tag)

export const preloadRoute = async (route: typeof SiteRoute.Type): Promise<void> => {
	if (route._tag === "Home") return Landing.preload()
	if (route._tag === "ThemeEditor" || (route._tag === "Themes" && route.search.theme !== undefined)) return ThemeEditor.preload()
	if (route._tag === "Themes") return ThemesGallery.preload()
	if (route._tag === "Theme") return ThemePage.preload()
	if (route._tag === "Quality") return QualityPage.preload()
	if (route._tag === "ItemGuide") return ComponentReference.preload()
	if (route._tag === "Component") {
		const item = componentOf(route.params.slug)
		if (item !== undefined) await preloadComponentDocument(item.slug)
		return
	}
	if (route._tag !== "Block" && route._tag !== "BlockPreview" && route._tag !== "BlockPreviewFixture" && route._tag !== "BlockPreviewAt") return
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
	ChangedRoute: { route: SiteRoute },
	CompletedLoadRoute: { route: SiteRoute },
	ToggledAppearance: {},
	ClickedMenu: {},
	ToggledMenu: { open: Schema.Boolean },
	ClickedMenuLink: {},
	PickedSearchResult: { href: Schema.String },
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
		// the phone's status bar follows the page (index.html sets it on load)
		for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) meta.content = value === "dark" ? "#0a0a0a" : "#ffffff"
		try { localStorage.setItem(appearanceKey, value) } catch { /* Appearance still applies to this tab. */ }
	}),
)

/**
 * Loads the next page's code before it replaces the current one. Rendered sooner, its lazy parts
 * would show their loading text first and then push everything below them down as they arrive.
 * A failed load still moves on, to the page's own error.
 */
const LoadRoute = Command.make("uicontext/LoadRoute", { args: { route: SiteRoute } }, ({ route }) =>
	Effect.promise(() => preloadRoute(route).catch(() => undefined)).pipe(Effect.as(Message.CompletedLoadRoute({ route }))),
)

// The router scrolls to a link's `#hash` as the navigation settles, while a page that loads code
// first isn't drawn yet. Once it is, its target gets the scroll the router couldn't give it.
const ScrollToHash = Command.make("uicontext/ScrollToHash", {}, () =>
	Effect.callback<void>((resume) => {
		requestAnimationFrame(() => {
			const id = decodeURIComponent(location.hash.slice(1))
			if (id !== "") document.getElementById(id)?.scrollIntoView()
			resume(Effect.void)
		})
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

const words = (text: string) => text.toLowerCase().split(/\W+/u).filter((word) => word.length > 3)

/** Every page the header search finds: the docs, each component by its group, and the blocks. */
const searchCommands: ReadonlyArray<CommandItem> = [
	...docPages.map(({ href, label }) => ({ id: href, label, group: "Docs" })),
	...categories.flatMap(({ title, items }) => items.filter(({ slug }) => itemGuides[slug] === undefined).map(({ slug, title: name, description }) => ({
		id: componentHref(slug),
		label: name,
		group: "Components",
		hint: title,
		keywords: [slug, ...words(description)],
	}))),
	{ id: blocksHref, label: "All blocks and templates", group: "Blocks" },
	{ id: "/themes", label: "Themes", group: "Docs", keywords: ["theme", "design", "language", "colors", "tokens", "dark"] },
	{ id: "/themes/editor", label: "Theme editor", group: "Docs", keywords: ["theme", "brand", "colors", "tokens", "dark"] },
	...themeNames.map((name) => ({ id: `/themes/${name}`, label: `${themeValues[name].label} theme`, group: "Docs", keywords: ["theme", "design", "language", ...words(themeValues[name].summary)] })),
	...Object.entries({ ...starters, ...blocks }).map(([slug, { title, description }]) => ({
		id: blockHref(slug),
		label: title,
		group: "Blocks",
		keywords: words(description),
	})),
]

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
	const twin = twinPath(page.path)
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
		// the page as Markdown, for coding agents; the page's copy and open actions read it too
		twin === undefined ? null : HtmlHead.link({ rel: "alternate", type: "text/markdown", href: twin, key: "markdown" }),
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

const Brand = <M>(h: Html.H<M>) =>
	h.a.attrs({ href: "/", ...sx(header.brand) }).children(h.span.attrs({ "aria-hidden": "true", ...sx(header.mark) }), "UiContext")

const SiteNoDeps = Html.component({
	name: "Site",
	props: Schema.Struct({ route: SiteRoute }),
	/** `route` is the page shown; `next` the one the URL names, shown once its code has loaded */
	model: Schema.Struct({ route: SiteRoute, next: SiteRoute, menu: Schema.Boolean }),
	message: Message,
	restore: false,
}).make({
	init: ({ props }) => ({ route: props.route, next: props.route, menu: false }),
	subscriptions: ({ model }) => [
		Router.subscription(SiteRoute, model.route, (route) => Message.ChangedRoute({ route })),
	],
	update: {
		ChangedRoute: ($, { route }) =>
			// the same page with a new search keeps rendering in step, so a field the search feeds keeps its caret
			route._tag === $.model.route._tag && SiteRoute.printPath(route) === SiteRoute.printPath($.model.route)
				? $.evolve({ route, next: route, menu: false })
				// a page with nothing to load is drawn in this update, so the router finds its `#hash`
				: !loadsCode(route) ? $.evolve({ route, next: route, menu: false })
				: $.evolve({ next: route, menu: false }).run(LoadRoute.make({ route })),
		// a later navigation wins over a slower earlier one
		CompletedLoadRoute: ($, { route }) =>
			SiteRoute.print(route) === SiteRoute.print($.model.next) ? $.evolve({ route }).run(ScrollToHash.make().pipe(Command.asNoop)) : $.model,
		ClickedMenu: ($) => $.evolve({ menu: (open) => !open }),
		ToggledMenu: ($, { open }) => $.evolve({ menu: open }),
		ClickedMenuLink: ($) => $.evolve({ menu: false }),
		ToggledAppearance: ($) => $.run(ToggleAppearance.make().pipe(Command.asNoop)),
		PickedSearchResult: ($, { href }) =>
			Option.match(SiteRoute.parse(href), {
				onNone: () => $.model,
				onSome: (route) => $.evolve({ menu: false }).run(Router.push(SiteRoute, route).pipe(Command.asNoop)),
			}),
	},
	head: ({ model: { route } }) => pageHead(route),
	view: (h, { route, next, menu }): View.Content<typeof Message.Type> => {
		const current = SiteRoute.printPath(route)
		const loading = SiteRoute.print(next) !== SiteRoute.print(route)
		const item = route._tag === "Component" ? componentOf(route.params.slug) : undefined
		const previewing = route._tag === "Block" || route._tag === "BlockPreview" || route._tag === "BlockPreviewFixture" || route._tag === "BlockPreviewAt"
		const starter = previewing ? starterOf(route.params.slug) : undefined
		const block = previewing ? blockOf(route.params.slug) : undefined
		const fallback = (result: { readonly _tag: string }) => h.p.attrs(waitAttrs()).children(
			result._tag === "Failure" ? "Couldn’t load this page. Reload to retry." : "Loading…",
		)
		// a full preview opens on its app's frame and grey rows, not a line of text
		const previewFallback = (result: { readonly _tag: string }) => result._tag === "Failure"
			? fallback(result)
			: h.div.attrs(sx(previewWait.root)).children(PreviewSkeleton(h))
		const content = (): View.Content<typeof Message.Type> => {
			switch (route._tag) {
				case "Home": return Landing(h, { fallback })
				case "Docs": return DocsLayout(h, "/docs", [Intro(h)], introLinks)
				case "Installation": return DocsLayout(h, current, [Installation(h)], installationLinks)
				case "Updating": return DocsLayout(h, current, [Updating(h)], updatingLinks)
				case "AiInterfaces": return DocsLayout(h, current, [AiInterfaces(h)], aiInterfaceLinks)
				case "Agents": return DocsLayout(h, current, [AgentSetup(h)], agentSetupLinks)
				case "Testing": return DocsLayout(h, current, [Testing(h)], testingLinks)
				case "ItemGuide": {
					const guide = guides.find(({ path }) => path === current)
					if (guide !== undefined && itemGuidePages.some(({ path }) => path === guide.path)) return DocsLayout(h, current, [ItemGuide(h, guide)], itemGuideLinks(guide))
					break
				}
				case "Quality": return DocsLayout(h, current, [QualityPage(h, { fallback })], qualityLinks)
				case "Components": return DocsLayout(h, current, [Catalog(h, { props: {} })])
				case "Component": if (item !== undefined) return DocsLayout(h, current, [ComponentDocument(h, item)], componentLinks(item.slug))
					break
				case "Blocks": return BlocksCatalog(h)
				case "Themes": return route.search.theme === undefined ? ThemesGallery(h, { fallback }) : ThemeEditor(h, { fallback })
				case "ThemeEditor": return ThemeEditor(h, { fallback })
				case "Theme": {
					const name = themeNames.find((n) => n === route.params.name)
					if (name !== undefined) return ThemePage(h, { key: name, props: { name }, fallback })
					break
				}
				case "Block":
					if (starter !== undefined) return StarterDetail(h, { key: starter.slug, props: { slug: starter.slug }, fallback })
					if (block !== undefined) return Blocks(h, { key: block.slug, props: { slug: block.slug }, fallback })
					break
				case "BlockPreview":
					if (starter !== undefined) return StandaloneStarter(h, { key: starter.slug, props: { slug: starter.slug }, fallback: previewFallback })
					if (block !== undefined) return StandaloneBlock(h, { key: block.slug, props: { slug: block.slug }, fallback })
					break
				case "BlockPreviewFixture":
					if (starter !== undefined && starter.preview?.fixtures?.includes(route.params.fixture) === true) {
						return StandaloneStarter(h, { key: `${starter.slug}:${route.params.fixture}`, props: { slug: starter.slug, fixture: route.params.fixture }, fallback: previewFallback })
					}
					break
				case "BlockPreviewAt":
					// the same page as the preview itself, so it hydrates; the app then opens this screen
					if (starter !== undefined) return StandaloneStarter(h, { key: starter.slug, props: { slug: starter.slug, at: `/${route.params["*"]}` }, fallback: previewFallback })
					break
			}
			return h.div.attrs(sx(notFound.root)).children(
				h.p.attrs(sx(notFound.code)).children("404"),
				h.h1.attrs(sx(notFound.title)).children("Page not found"),
				h.p.attrs(sx(notFound.text)).children("The page you’re looking for moved or never existed."),
				h.div.attrs(sx(pill.row)).children(
					h.a.attrs({ href: componentIndex, ...sx(pill.root, pill.primary) }).children("Browse components"),
					h.a.attrs({ href: "/", ...sx(pill.root) }).children("Home"),
				),
			)
		}
		const docsActive = route._tag === "Docs" || route._tag === "Installation" || route._tag === "Updating" || route._tag === "AiInterfaces" || route._tag === "Agents" || route._tag === "Quality"
		const componentsActive = route._tag === "Components" || route._tag === "Component"
		const blocksActive = route._tag === "Blocks" || route._tag === "Block" || route._tag === "BlockPreview" || route._tag === "BlockPreviewFixture" || route._tag === "BlockPreviewAt"
		const themesActive = route._tag === "Themes" || route._tag === "ThemeEditor" || route._tag === "Theme"
		const mainLinks = (inSheet: boolean) => {
			const link = (key: string, href: string, label: string, active: boolean) =>
				h.a.key(key).attrs({ href, "aria-current": active ? "page" : undefined, ...sx(inSheet ? [sheet.link, active && sheet.current] : [header.navLink, active && header.navCurrent]) }).children(label)
			return [
				link("docs", "/docs", "Docs", docsActive),
				link("components", componentIndex, "Components", componentsActive),
				link("blocks", blocksHref, "Blocks", blocksActive),
				// how an Effect UI Native app starts, one click from anywhere
				link("native", nativeHref, "Native", false),
				link("themes", "/themes", "Themes", themesActive),
			]
		}
		// a full preview is the block or app alone, edge to edge: no site header or footer around it
		const bare = route._tag === "BlockPreview" ? starter !== undefined || block !== undefined
			: route._tag === "BlockPreviewFixture" ? starter?.preview?.fixtures?.includes(route.params.fixture) === true
			: route._tag === "BlockPreviewAt" && starter !== undefined
		if (bare) {
			return h.div.attrs(sx(shell.site)).children(
				h.main.attrs({ id: "main", tabindex: "-1", "aria-busy": loading ? "true" : undefined, ...sx(shell.main, shell.bareMain) }).children(content()),
			)
		}
		return h.div.attrs(sx(shell.site)).children(
			h.a.attrs({ href: "#main", ...sx(shell.skipLink) }).children("Skip to content"),
			// On phones the header keeps the brand and icons; the sections and every docs page sit in this
			// sheet (a native popover: light dismiss, Escape, the top layer). Following a link closes it.
			h.div
				.attrs({ id: "site-menu", role: "dialog", "aria-label": "Menu", ...sx(sheet.root) })
				.popover("auto", menu)
				.on("toggle", ({ open }) => Message.ToggledMenu({ open }))
				.children(
					h.div.attrs(sx(sheet.head)).children(
						h.span.attrs(sx(sheet.title)).children("Menu"),
						h.button.attrs({ type: "button", "aria-label": "Close menu", ...sx(header.iconAction) })
							.on("click", Message.ToggledMenu({ open: false }))
							.children(Icon(h, "close", 18)),
					),
					h.div.attrs(sx(sheet.body)).onMount(CloseOnLink({})).children(
						h.nav.attrs({ "aria-label": "Sections", ...sx(sheet.sections) }).children(
							mainLinks(true),
							h.a.key("github").attrs({ href: github, ...sx(sheet.link) }).children("GitHub", h.span.attrs(sx(sheet.external)).children(Icon(h, "diagonal", 13))),
						),
						DocsNav(h, current, true),
					),
				),
			h.header.attrs(sx(header.bar)).children(
				h.div.attrs({ "data-site-header": "", ...sx(header.inner) }).children(
					Brand(h),
					h.nav.attrs({ "aria-label": "Main navigation", ...sx(header.nav) }).children(mainLinks(false)),
					h.div.attrs(sx(header.utilities)).children(
						h.div.attrs(sx(header.search)).children(
							CommandMenu(h, {
								key: "site-search",
								props: {
									commands: searchCommands,
									agentId: "site-search",
									label: "Search documentation",
									placeholder: "Search docs, components and blocks…",
									trigger: "Search documentation…",
									// a page whose example is a command menu, or an app template with its own, keeps ⌘K for it
									shortcut: !(route._tag === "Component" && route.params.slug === "command-menu") && starter === undefined,
								},
								onEmit: only({
									RequestedCommand: ({ id }) => Message.PickedSearchResult({ href: id }),
								}),
							}),
						),
						h.a.attrs({ href: github, "aria-label": "UiContext on GitHub", title: "GitHub", ...sx(header.iconAction, header.github) }).children(Icon(h, "github", 17)),
						h.button.attrs({ type: "button", "data-appearance-toggle": "", ...sx(header.iconAction) }).on("click", Message.ToggledAppearance()).children(
							h.span.attrs(sx(whenAppearance.light)).children(Icon(h, "moon", 17), h.span.attrs(sx(visuallyHidden)).children("Switch to dark mode")),
							h.span.attrs(sx(whenAppearance.dark)).children(Icon(h, "sun", 17), h.span.attrs(sx(visuallyHidden)).children("Switch to light mode")),
						),
						h.button.attrs({
							type: "button", "aria-label": "Open menu", ...sx(header.iconAction, header.menuButton),
							"aria-controls": "site-menu", "aria-expanded": menu ? "true" : "false",
						}).on("click", Message.ClickedMenu()).children(Icon(h, "menu", 18)),
					),
				),
			),
			// the next page's code is on its way: a bar over the top edge, shown only if the wait is noticeable
			loading && h.div.attrs({ "aria-hidden": "true", ...sx(progress.root) }).children(h.span.attrs(sx(progress.bar))),
			h.main.attrs({ id: "main", tabindex: "-1", "aria-busy": loading ? "true" : undefined, ...sx(shell.main) }).children(content()),
			h.footer.attrs(sx(footer.root)).children(
				h.div.attrs(sx(footer.inner)).children(
					h.div.attrs(sx(footer.brand)).children(
						Brand(h),
						h.p.attrs(sx(footer.line)).children("Components and app templates for Effect UI and Effect UI Native."),
					),
					h.nav.attrs({ "aria-label": "Footer", ...sx(footer.links) }).children(
						h.div.attrs(sx(footer.group)).children(
							h.h2.attrs(sx(footer.heading)).children("Project"),
							h.a.attrs({ href: github, ...sx(footer.link) }).children("GitHub"),
							h.a.attrs({ href: `${github}/blob/main/LICENSE`, ...sx(footer.link) }).children("MIT license"),
							h.a.attrs({ href: "/llms.txt", ...sx(footer.link) }).children("llms.txt"),
							h.a.attrs({ href: "/quality", ...sx(footer.link) }).children("Quality"),
						),
					),
				),
			),
		)
	},
})

// The home page holds live apps with their own shortcuts: the page hears keys only while focus is outside them.
export const Site = Component.provide(SiteNoDeps, pageKeys)
