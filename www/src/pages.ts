// What search engines and link previews read about each page: its canonical address, title,
// description and breadcrumb trail, plus the list of pages to prerender and put in the sitemap.
// Plain data, so the Vite config and the server entry can both import it.
import { blocks } from "../../scripts/blocks.ts"
import { catalog, renamed } from "../../scripts/catalog.ts"
import { nativeOnly } from "../../scripts/hosts.ts"
import { starters } from "../../scripts/starters.ts"
import { themeNames, themeValues } from "../../src/themeValues.ts"

export const siteUrl = "https://uicontext.com"
export const siteName = "UiContext"
export const repository = "https://github.com/checkfu/uicontext"
export const homeTitle = "UiContext — Effect UI components and app templates"
export const siteDescription =
	"Components and app templates for Effect UI and Effect UI Native, for web, iOS and Android, from a button to a whole app. Install the source with the shadcn CLI."
export const ogImage = { path: "/og.png", width: 1200, height: 630, alt: "UiContext — Components and app templates for Effect UI and Effect UI Native" }

export type Crumb = { readonly name: string; readonly path: string }
export type Page = {
	readonly title: string
	readonly description: string
	/** The canonical path. */
	readonly path: string
	readonly crumbs: ReadonlyArray<Crumb>
	readonly kind: "home" | "doc" | "component" | "block" | "preview" | "not-found"
	readonly index: boolean
}

const docs: Crumb = { name: "Docs", path: "/docs" }
const componentsCrumb: Crumb = { name: "Components", path: "/docs/components" }
const blocksCrumb: Crumb = { name: "Blocks", path: "/blocks" }

/**
 * Catalog items whose docs are a guide or another page: they stay installable, but have no component
 * page of their own, and their old address redirects there.
 */
const languages = ["german", "french", "spanish", "japanese", "arabic"].map((language) => [`${language}-labels`, "/docs/localization"] as const)
export const itemGuides: Readonly<Record<string, string>> = {
	testing: "/docs/testing",
	"app-setup": "/docs/installation",
	"app-bootstrap": "/docs/app",
	locale: "/docs/localization",
	...Object.fromEntries(languages),
	themes: "/themes",
	"theme-spec": "/themes",
	"canvas-model": "/docs/canvas-model",
}

/** The guides that took over an item's page: each item's install line and API reference are there. */
export const itemGuidePages: ReadonlyArray<{ readonly path: string; readonly title: string; readonly label: string; readonly description: string }> = [
	{ path: "/docs/app", title: "Start an app", label: "Start an app", description: "createApp starts an app from its routes, with sign-in in front and the shell and pages behind it." },
	{ path: "/docs/localization", title: "Localization", label: "Localization", description: "Set one locale for the app: every piece takes its language, formats, reading direction and labels from it." },
	{ path: "/docs/canvas-model", title: "Canvas model", label: "Canvas model", description: "The scene, camera and undo behind every canvas, as pure functions you can test on a server." },
]

/** Addresses that moved, and where to: the host redirects them, and so does the browser in dev. */
export const movedPages: ReadonlyArray<readonly [from: string, to: string]> = [
	["/templates", "/blocks#starters"],
	...Object.entries(itemGuides).map(([slug, to]) => [`/docs/components/${slug}`, to] as const),
]

// a piece only Effect UI Native has installs as `<slug>-native`
const nativePages = Object.entries(nativeOnly).flatMap(([slug, piece]) => (piece.page === undefined ? [] : [[slug, [piece.title, piece.description]] as const]))
const componentEntries = [
	...Object.values(catalog).flatMap((entries) => Object.entries(entries)).filter(([slug]) => !Object.hasOwn(itemGuides, slug)),
	...nativePages,
]
const componentCount = componentEntries.length

const componentPage = (slug: string): Page | undefined => {
	const entry = componentEntries.find(([key]) => key === slug)
	if (entry === undefined) return undefined
	const [, [title, description]] = entry
	const native = nativePages.some(([key]) => key === slug)
	return {
		title: native ? `${title} — Effect UI Native component` : `${title} — Effect UI component`,
		description: `${description} Install the editable source with npx shadcn@latest add https://uicontext.com/r/${native ? `${slug}-native` : slug}.json.`,
		path: `/docs/components/${slug}`,
		crumbs: [docs, componentsCrumb, { name: title, path: `/docs/components/${slug}` }],
		kind: "component",
		index: true,
	}
}

const blockEntry = (slug: string) =>
	Object.hasOwn(starters, slug) && starters[slug] !== undefined ? { ...starters[slug], starter: true }
		: Object.hasOwn(blocks, slug) ? { ...blocks[slug as keyof typeof blocks], starter: false }
		: undefined

/** Blocks merged into another: their old pages show the new one, which is the page to index. */
const movedBlocks = Object.entries(renamed).filter(([, now]) => Object.hasOwn(blocks, now))

const blockPage = (slug: string): Page | undefined => {
	const moved = movedBlocks.find(([old]) => old === slug)?.[1]
	if (moved !== undefined) {
		const page = blockPage(moved)
		return page === undefined ? undefined : { ...page, index: false }
	}
	const entry = blockEntry(slug)
	if (entry === undefined) return undefined
	return {
		title: `${entry.title} — Effect UI ${entry.starter ? "app template" : "block"}`,
		description: `${entry.description} ${entry.starter ? "A complete Effect UI app with sample data and agent tools." : "A working Effect UI screen with sample data."}`,
		path: `/blocks/${slug}`,
		crumbs: [blocksCrumb, { name: entry.title, path: `/blocks/${slug}` }],
		kind: "block",
		index: true,
	}
}

const themesCrumb: Crumb = { name: "Themes", path: "/themes" }

const themePage = (slug: string): Page | undefined => {
	const name = themeNames.find((n) => n === slug)
	if (name === undefined) return undefined
	const { label, summary } = themeValues[name]
	return {
		title: `${label} theme`,
		description: `${summary} See its spec sheet and copy its tokens as StyleX, CSS or JSON.`,
		path: `/themes/${name}`,
		crumbs: [themesCrumb, { name: label, path: `/themes/${name}` }],
		kind: "doc",
		index: true,
	}
}

const notFound: Page = {
	title: "Page not found",
	description: "This page doesn’t exist. Browse UiContext’s Effect UI components and blocks.",
	path: "/404",
	crumbs: [],
	kind: "not-found",
	index: false,
}

/** The page at a path, as the router would read it. Unknown paths are `notFound`. */
export const pageAt = (path: string): Page => {
	const segments = path.replace(/\/+$/, "").split("/").slice(1)
	const guide = itemGuidePages.find((page) => page.path === `/${segments.join("/")}`)
	if (guide !== undefined) return { title: guide.title, description: guide.description, path: guide.path, crumbs: [docs, { name: guide.label, path: guide.path }], kind: "doc", index: true }
	switch (segments.join("/")) {
		case "":
			return { title: homeTitle, description: siteDescription, path: "/", crumbs: [], kind: "home", index: true }
		case "docs":
			return {
				title: "Introduction",
				description: "How UiContext works. Install a component’s source with the shadcn CLI, then build whole apps from pieces that fit together.",
				path: "/docs",
				crumbs: [docs],
				kind: "doc",
				index: true,
			}
		case "docs/installation":
			return {
				title: "Installation",
				description: "Set up a new Effect UI app, add UiContext to one you have, or start an Effect UI Native app.",
				path: "/docs/installation",
				crumbs: [docs, { name: "Installation", path: "/docs/installation" }],
				kind: "doc",
				index: true,
			}
		case "docs/updating":
			return {
				title: "Updating",
				description: "Track which UiContext items an app installed. Update one to a newer commit and review the diff.",
				path: "/docs/updating",
				crumbs: [docs, { name: "Updating", path: "/docs/updating" }],
				kind: "doc",
				index: true,
			}
		case "docs/ai-interfaces":
			return {
				title: "Build AI interfaces with Effect UI",
				description: "Which UiContext components to use for chat, approvals and agent runs.",
				path: "/docs/ai-interfaces",
				crumbs: [docs, { name: "AI interfaces", path: "/docs/ai-interfaces" }],
				kind: "doc",
				index: true,
			}
		case "docs/agents":
			return {
				title: "Use with coding agents",
				description: "Add UiContext’s MCP server to your coding agent in one line. It finds components, reads their docs and installs them.",
				path: "/docs/agents",
				crumbs: [docs, { name: "Coding agents", path: "/docs/agents" }],
				kind: "doc",
				index: true,
			}
		case "docs/testing":
			return {
				title: "Testing",
				description: "Test your app the way people and agents use it: find pieces by role and name, or work them through their agent contracts.",
				path: "/docs/testing",
				crumbs: [docs, { name: "Testing", path: "/docs/testing" }],
				kind: "doc",
				index: true,
			}
		case "quality":
			return {
				title: "Quality",
				description: "The checks every UiContext piece passes before the site deploys, from accessibility to a clean install.",
				path: "/quality",
				crumbs: [docs, { name: "Quality", path: "/quality" }],
				kind: "doc",
				index: true,
			}
		case "docs/components":
			return {
				title: "Effect UI components",
				description: `Browse ${componentCount} editable Effect UI components, from buttons to agent run views, many with an Effect UI Native view too.`,
				path: "/docs/components",
				crumbs: [docs, componentsCrumb],
				kind: "doc",
				index: true,
			}
		case "themes":
			return {
				title: "Themes",
				description: "Eight design languages for UiContext, each with its own type, shape and motion. Read the spec sheets and copy the tokens.",
				path: "/themes",
				crumbs: [themesCrumb],
				kind: "doc",
				index: true,
			}
		case "themes/editor":
			return {
				title: "Theme editor",
				description: "Make UiContext match your brand. Tune a design language over real screens, check contrast, and export a StyleX theme.",
				path: "/themes/editor",
				crumbs: [themesCrumb, { name: "Editor", path: "/themes/editor" }],
				kind: "doc",
				index: true,
			}
		case "blocks":
			return {
				title: "Effect UI blocks and app templates",
				description: "Effect UI app templates and screens to install and edit, from an issue tracker to a coding agent workspace, on web, iOS and Android.",
				path: "/blocks",
				crumbs: [blocksCrumb],
				kind: "doc",
				index: true,
			}
	}
	const [first, second, third, fourth, fifth] = segments
	if (first === "docs" && second === "components" && third !== undefined && fourth === undefined) return componentPage(third) ?? notFound
	if (first === "blocks" && second !== undefined && third === undefined) return blockPage(second) ?? notFound
	if (first === "themes" && second !== undefined && third === undefined) return themePage(second) ?? notFound
	if (first === "blocks" && second !== undefined && third === "preview" && fourth === undefined) {
		const block = blockPage(second)
		// A full-window preview: crawlable for links, but the block's own page is the one to index.
		return block === undefined ? notFound : { ...block, title: `${block.title} preview`, kind: "preview", index: false }
	}
	if (first === "blocks" && second !== undefined && third === "preview" && fourth !== undefined && fifth === undefined) {
		const block = blockPage(second)
		const offered = starters[second]?.preview?.fixtures?.some((fixture) => fixture === fourth) === true
		const label = fourth === "worst" ? "worst case" : "empty"
		if (block !== undefined && offered) return { ...block, title: `${block.title} preview, ${label}`, kind: "preview", index: false }
	}
	// a screen inside a template's full preview, such as `/blocks/email/preview/mail/inbox/42`: the preview's page
	if (first === "blocks" && second !== undefined && third === "preview" && fourth !== undefined && starters[second] !== undefined) {
		const block = blockPage(second)
		if (block !== undefined) return { ...block, title: `${block.title} preview`, kind: "preview", index: false }
	}
	return notFound
}

/** Every page the site serves, for prerendering. */
export const allPaths: ReadonlyArray<string> = [
	"/",
	"/docs",
	"/docs/installation",
	"/docs/updating",
	"/docs/ai-interfaces",
	"/docs/agents",
	"/docs/testing",
	...itemGuidePages.map(({ path }) => path),
	"/quality",
	"/docs/components",
	...componentEntries.map(([slug]) => `/docs/components/${slug}`),
	"/blocks",
	"/themes",
	"/themes/editor",
	...themeNames.map((name) => `/themes/${name}`),
	...[...Object.keys(starters), ...Object.keys(blocks), ...movedBlocks.map(([old]) => old)].flatMap((slug) => [`/blocks/${slug}`, `/blocks/${slug}/preview`]),
	...Object.entries(starters).flatMap(([slug, starter]) => (starter.preview?.fixtures ?? []).map((fixture) => `/blocks/${slug}/preview/${fixture}`)),
]

/** The pages to list in the sitemap: the indexable ones, at their canonical paths. */
export const sitemapPaths = (): ReadonlyArray<string> =>
	allPaths.map(pageAt).filter((page) => page.index && page.kind !== "not-found").map((page) => page.path)

/**
 * The page's Markdown twin, for coding agents: `/docs/components/button` → `/docs/components/button.md`,
 * the home page → `/index.md`. A preview shares its block's twin; an unknown path has none.
 */
export const twinPath = (path: string): string | undefined => {
	const page = pageAt(path)
	return page.kind === "not-found" ? undefined : page.path === "/" ? "/index.md" : `${page.path}.md`
}

/** Every twin, once each, in the order of `allPaths`. */
export const twinPaths: ReadonlyArray<string> = [...new Set(allPaths.flatMap((path) => twinPath(path) ?? []))]

export const absolute = (path: string) => `${siteUrl}${path === "/" ? "/" : path}`

export const sitemapXml = () =>
	[
		`<?xml version="1.0" encoding="UTF-8"?>`,
		`<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">`,
		...sitemapPaths().map((path) => `  <url><loc>${absolute(path)}</loc></url>`),
		`</urlset>`,
		"",
	].join("\n")

export const robotsTxt = () => `User-agent: *\nAllow: /\n\nSitemap: ${siteUrl}/sitemap.xml\n`

/**
 * The host's rewrites: a screen inside a template's full preview (`/blocks/email/preview/mail/inbox/42`, where
 * an embedded template's links lead) serves the preview's page, which then opens that screen. A
 * stress case or an empty workspace keeps its own page, so it comes first.
 */
export const redirectsFile = () =>
	movedPages.map(([from, to]) => `${from} ${to} 301`).join("\n") + "\n" + Object.entries(starters).flatMap(([slug, starter]) => [
		...(starter.preview?.fixtures ?? []).map((fixture) => `/blocks/${slug}/preview/${fixture} /blocks/${slug}/preview/${fixture} 200`),
		`/blocks/${slug}/preview/* /blocks/${slug}/preview 200`,
	]).join("\n") + "\n"
