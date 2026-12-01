// What search engines and link previews read about each page: its canonical address, title,
// description and breadcrumb trail, plus the list of pages to prerender and put in the sitemap.
// Plain data, so the Vite config and the server entry can both import it.
import { blocks } from "../../scripts/blocks.ts"
import { catalog } from "../../scripts/catalog.ts"
import { starters } from "../../scripts/starters.ts"

export const siteUrl = "https://uicontext.com"
export const siteName = "UiContext"
export const repository = "https://github.com/checkfu/uicontext"
export const homeTitle = "UiContext — Components for Effect UI"
export const siteDescription =
	"Editable components and app starters for Effect UI and StyleX. Install each item’s source into your app with the shadcn CLI."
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

// The introduction at /docs is the home page’s content, so the Docs crumb links to "/".
const docs: Crumb = { name: "Docs", path: "/" }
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
	Object.hasOwn(starters, slug) ? { ...starters[slug as keyof typeof starters], starter: true }
		: Object.hasOwn(blocks, slug) ? { ...blocks[slug as keyof typeof blocks], starter: false }
		: undefined

const blockPage = (slug: string): Page | undefined => {
	const entry = blockEntry(slug)
	if (entry === undefined) return undefined
	return {
		title: `${entry.title} — Effect UI ${entry.starter ? "app starter" : "block"}`,
		description: `${entry.description} A working Effect UI and StyleX ${entry.starter ? "starter" : "screen"} with editable source and sample data.`,
		path: `/blocks/${slug}`,
		crumbs: [blocksCrumb, { name: entry.title, path: `/blocks/${slug}` }],
		kind: "block",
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
		// The introduction shows the home page's content, so it points search engines at "/".
		case "docs":
			return { title: "Introduction", description: siteDescription, path: "/", crumbs: [docs], kind: "doc", index: false }
		case "docs/installation":
			return {
				title: "Installation",
				description: "Set up Effect UI, StyleX and TypeScript in your app, then add UiContext components with the shadcn CLI.",
				path: "/docs/installation",
				crumbs: [docs, { name: "Installation", path: "/docs/installation" }],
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
				description: `Browse ${componentCount} editable Effect UI and StyleX components: forms, app shells, record views, editors and agent interfaces.`,
				path: "/docs/components",
				crumbs: [docs, componentsCrumb],
				kind: "doc",
				index: true,
			}
		case "blocks":
			return {
				title: "Effect UI blocks and app starters",
				description: "Working Effect UI app starters and screens: issue tracker, automation builder, tables, coding agent workspace and personal assistant.",
				path: "/blocks",
				crumbs: [blocksCrumb],
				kind: "doc",
				index: true,
			}
	}
	const [first, second, third, fourth] = segments
	if (first === "docs" && second === "components" && third !== undefined && fourth === undefined) return componentPage(third) ?? notFound
	if (first === "blocks" && second !== undefined && third === undefined) return blockPage(second) ?? notFound
	if (first === "blocks" && second !== undefined && third === "preview" && fourth === undefined) {
		const block = blockPage(second)
		// A full-window preview: crawlable for links, but the block's own page is the one to index.
		return block === undefined ? notFound : { ...block, title: `${block.title} preview`, kind: "preview", index: false }
	}
	return notFound
}

/** Every page the site serves, for prerendering. */
export const allPaths: ReadonlyArray<string> = [
	"/",
	"/docs",
	"/docs/installation",
	"/docs/ai-interfaces",
	"/docs/components",
	...componentEntries.map(([slug]) => `/docs/components/${slug}`),
	"/blocks",
	...[...Object.keys(starters), ...Object.keys(blocks)].flatMap((slug) => [`/blocks/${slug}`, `/blocks/${slug}/preview`]),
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
		link("Installation", "/docs/installation", pageAt("/docs/installation").description),
		link("Build AI interfaces", "/docs/ai-interfaces", pageAt("/docs/ai-interfaces").description),
		link("Components", "/docs/components", pageAt("/docs/components").description),
		link("Blocks", "/blocks", pageAt("/blocks").description),
		"",
		...Object.entries(catalog).flatMap(([group, entries]) => [
			`## Components: ${group}`,
			"",
			...Object.entries(entries).map(([slug, [title, description]]) => link(title, `/docs/components/${slug}`, description)),
			"",
		]),
		"## Blocks and app starters",
		"",
		...blockLinks,
		"",
	].join("\n")
}

export const robotsTxt = () => `User-agent: *\nAllow: /\n\nSitemap: ${siteUrl}/sitemap.xml\n`
