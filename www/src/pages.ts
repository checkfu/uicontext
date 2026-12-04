// What search engines and link previews read about each page: its canonical address, title,
// description and breadcrumb trail, plus the list of pages to prerender and put in the sitemap.
// Plain data, so the Vite config and the server entry can both import it.
import { blocks } from "../../scripts/blocks.ts"
import { catalog } from "../../scripts/catalog.ts"
import { starters } from "../../scripts/starters.ts"
import { themeNames, themeValues } from "../../src/themeValues.ts"

export const siteUrl = "https://uicontext.com"
export const siteName = "UiContext"
export const repository = "https://github.com/checkfu/uicontext"
export const homeTitle = "UiContext — Components for whole apps with Effect UI"
export const siteDescription =
	"Editable components and app templates for Effect UI and StyleX: data grids, boards, threads, approvals and run history that share one domain language. Install the source with the shadcn CLI."
export const ogImage = { path: "/og.png", width: 1200, height: 630, alt: "UiContext — Components for Effect UI and StyleX" }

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

const componentEntries = Object.values(catalog).flatMap((entries) => Object.entries(entries))
const componentCount = componentEntries.length

const componentPage = (slug: string): Page | undefined => {
	const entry = componentEntries.find(([key]) => key === slug)
	if (entry === undefined) return undefined
	const [, [title, description]] = entry
	return {
		title: `${title} — Effect UI component`,
		description: `${description} Editable Effect UI and StyleX source you install with npx shadcn add checkfu/uicontext/${slug}.`,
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

const blockPage = (slug: string): Page | undefined => {
	const entry = blockEntry(slug)
	if (entry === undefined) return undefined
	return {
		title: `${entry.title} — Effect UI ${entry.starter ? "app template" : "block"}`,
		description: `${entry.description} ${entry.starter ? "A complete Effect UI and StyleX app with routes, typed services, sample data and agent tools." : "A working Effect UI and StyleX screen with editable source and sample data."}`,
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
		description: `${summary} The full spec sheet, its signature piece and its tokens as StyleX, CSS variables and JSON.`,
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
	switch (segments.join("/")) {
		case "":
			return { title: homeTitle, description: siteDescription, path: "/", crumbs: [], kind: "home", index: true }
		case "docs":
			return {
				title: "Introduction",
				description: "How UiContext works: install a component's source with the shadcn CLI, then build issue trackers, doc workspaces, workflow builders and agents from pieces that share one domain language.",
				path: "/docs",
				crumbs: [docs],
				kind: "doc",
				index: true,
			}
		case "docs/installation":
			return {
				title: "Installation",
				description: "Start a new Effect UI app in minutes: app setup, the bootstrap and a first component. Or add UiContext to an existing app or a monorepo package.",
				path: "/docs/installation",
				crumbs: [docs, { name: "Installation", path: "/docs/installation" }],
				kind: "doc",
				index: true,
			}
		case "docs/updating":
			return {
				title: "Updating",
				description: "Record which UiContext items an app installed in uicontext.lock.json, then update an item to a newer commit and review the diff.",
				path: "/docs/updating",
				crumbs: [docs, { name: "Updating", path: "/docs/updating" }],
				kind: "doc",
				index: true,
			}
		case "docs/ai-interfaces":
			return {
				title: "Build AI interfaces with Effect UI",
				description: "Pick UiContext components for conversations, decisions, agent runs and reviewable results: threads, composers, approvals, inboxes and more.",
				path: "/docs/ai-interfaces",
				crumbs: [docs, { name: "AI interfaces", path: "/docs/ai-interfaces" }],
				kind: "doc",
				index: true,
			}
		case "docs/components":
			return {
				title: "Effect UI components",
				description: `Browse ${componentCount} editable Effect UI and StyleX components: primitives, overlays, record views, documents, conversation, agents and automation.`,
				path: "/docs/components",
				crumbs: [docs, componentsCrumb],
				kind: "doc",
				index: true,
			}
		case "themes":
			return {
				title: "Themes",
				description: "Eight design languages for UiContext, each a whole personality: surfaces, type, corners, elevation, density, icons and motion, with a spec sheet and tokens to copy.",
				path: "/themes",
				crumbs: [themesCrumb],
				kind: "doc",
				index: true,
			}
		case "themes/editor":
			return {
				title: "Theme editor",
				description: "Make UiContext match your brand: start from a design language, set colors, type, shape, density, elevation and motion over real screens in light and dark, check contrast, then export a StyleX theme.",
				path: "/themes/editor",
				crumbs: [themesCrumb, { name: "Editor", path: "/themes/editor" }],
				kind: "doc",
				index: true,
			}
		case "blocks":
			return {
				title: "Effect UI blocks and app templates",
				description: "Working Effect UI app templates and screens: issue tracker, automation builder, tables, coding agent workspace and personal assistant.",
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
		return block === undefined || !offered ? notFound : { ...block, title: `${block.title} preview, ${label}`, kind: "preview", index: false }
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
	"/docs/components",
	...componentEntries.map(([slug]) => `/docs/components/${slug}`),
	"/blocks",
	"/themes",
	"/themes/editor",
	...themeNames.map((name) => `/themes/${name}`),
	...[...Object.keys(starters), ...Object.keys(blocks)].flatMap((slug) => [`/blocks/${slug}`, `/blocks/${slug}/preview`]),
	...Object.entries(starters).flatMap(([slug, starter]) => (starter.preview?.fixtures ?? []).map((fixture) => `/blocks/${slug}/preview/${fixture}`)),
]

/** The pages to list in the sitemap: the indexable ones, at their canonical paths. */
export const sitemapPaths = (): ReadonlyArray<string> =>
	allPaths.map(pageAt).filter((page) => page.index && page.kind !== "not-found").map((page) => page.path)

export const absolute = (path: string) => `${siteUrl}${path === "/" ? "/" : path}`

export const sitemapXml = () =>
	[
		`<?xml version="1.0" encoding="UTF-8"?>`,
		`<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">`,
		...sitemapPaths().map((path) => `  <url><loc>${absolute(path)}</loc></url>`),
		`</urlset>`,
		"",
	].join("\n")

/** A plain-text map of the site for language models (https://llmstxt.org). */
export const llmsTxt = () => {
	const link = (title: string, path: string, description: string) => `- [${title}](${absolute(path)}): ${description}`
	const blockLinks = [...Object.keys(starters), ...Object.keys(blocks)].flatMap((slug) => {
		const entry = blockEntry(slug)
		return entry === undefined ? [] : [link(entry.title, `/blocks/${slug}`, entry.description)]
	})
	return [
		`# ${siteName}`,
		"",
		`> ${siteDescription}`,
		"",
		`Every component and block is source you own: \`npx shadcn add checkfu/uicontext/<name>\` copies it into your app. Source: ${repository}`,
		"",
		"## Docs",
		"",
		link("Introduction", "/docs", pageAt("/docs").description),
		link("Installation", "/docs/installation", pageAt("/docs/installation").description),
		link("Updating", "/docs/updating", pageAt("/docs/updating").description),
		link("Build AI interfaces", "/docs/ai-interfaces", pageAt("/docs/ai-interfaces").description),
		link("Components", "/docs/components", pageAt("/docs/components").description),
		link("Blocks", "/blocks", pageAt("/blocks").description),
		link("Themes", "/themes", pageAt("/themes").description),
		link("Theme editor", "/themes/editor", pageAt("/themes/editor").description),
		"",
		"## Themes",
		...themeNames.map((name) => link(themeValues[name].label, `/themes/${name}`, themeValues[name].summary)),
		"",
		...Object.entries(catalog).flatMap(([group, entries]) => [
			`## Components: ${group}`,
			"",
			...Object.entries(entries).map(([slug, [title, description]]) => link(title, `/docs/components/${slug}`, description)),
			"",
		]),
		"## Blocks and app templates",
		"",
		...blockLinks,
		"",
	].join("\n")
}

export const robotsTxt = () => `User-agent: *\nAllow: /\n\nSitemap: ${siteUrl}/sitemap.xml\n`
