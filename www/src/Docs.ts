import { Component } from "effect/ui"
import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import { CodeLines } from "./Code.ts"
import { contractOf } from "./ComponentContracts.ts"
import { categories, componentHref, componentIndex, componentOf, components, itemGuides, previewOf, sourceHref } from "./components.ts"
import type { CatalogItem } from "./components.ts"
import { CopyIcon } from "./Copy.ts"
import { examplesOf } from "./examples/index.ts"
import { preloadExamples, usageSource } from "./ExampleSource.ts"
import { documented } from "./generated/documented.ts"
import { highlight } from "./Highlight.ts"
import { Icon } from "./icons.ts"
import { Scrollspy } from "./Motion.ts"
import { hasKeyboard } from "./keyboardSlugs.ts"
import { accessibility } from "./notes.ts"
import { whenInstead } from "../../scripts/catalog.ts"
import { PageActions } from "./PageActions.ts"
import { Preview, preloadPreview } from "./Preview.ts"
import { prerenderedPreviewAttrs } from "./PreviewAttrs.ts"

export const aiInterfacesHref = "/docs/ai-interfaces"
export const agentsHref = "/docs/agents"
export const testingHref = "/docs/testing"

/** A one-line command with a copy button, for page headers. */
export const CommandBlock = <M>(h: Html.H<M>, value: string, accessibleName: string): View.Content<M> =>
	h.div.attr("class", "command-block").children(
		h.code.attr("translate", "no").children(value),
		// keyed by its name too: a page may show one command twice
		CopyIcon(h, { key: `${accessibleName}: ${value}`, props: { value, label: accessibleName } }),
	)

const ExampleBlock = Component.lazy("ExampleBlock", () => import("./ExampleBlock.ts").then((m) => m.ExampleBlock))
const ComponentReference = Component.lazy("ComponentReference", () => import("./Reference.ts").then((m) => m.ComponentReference))
const ContractExample = Component.lazy("ContractExample", () => import("./ContractExample.ts").then((m) => m.ContractExample))
const KeyboardTable = Component.lazy("KeyboardTable", () => import("./KeyboardTable.ts").then((m) => m.KeyboardTable))
const QualityStrip = Component.lazy("QualityStrip", () => import("./Quality.ts").then((m) => m.QualityStrip))

export const docPages = [
	{ href: "/docs", label: "Introduction" },
	{ href: "/docs/installation", label: "Installation" },
	{ href: "/docs/updating", label: "Updating" },
	{ href: aiInterfacesHref, label: "AI interfaces" },
	{ href: agentsHref, label: "Coding agents" },
	{ href: testingHref, label: "Testing" },
	{ href: "/quality", label: "Quality" },
	{ href: componentIndex, label: "Components" },
] as const

export const DocsSidebar = <M>(h: Html.H<M>, current: string): View.Content<M> =>
	h.aside.attr("class", "docs-sidebar").children(DocsNav(h, current))

/** The documentation links, in the sidebar on wide screens and in the menu sheet on phones. */
export const DocsNav = <M>(h: Html.H<M>, current: string): View.Content<M> =>
	h.nav.attrs({ "aria-label": "Documentation", class: "docs-nav" }).children(
		h.div.attr("class", "sidebar-group").children(
			h.h2.children("Get started"),
			docPages.map(({ href, label }) => h.a.key(href).attrs({ href, "aria-current": current === href ? "page" : undefined }).children(label)),
		),
		categories.map(({ id, title, items }) =>
			h.div.key(id).attr("class", "sidebar-group").children(
				h.h2.children(title),
				items.filter(({ slug }) => itemGuides[slug] === undefined).map(({ slug, title }) => {
					const href = componentHref(slug)
					return h.a.key(slug).attrs({ href, "aria-current": href === current ? "page" : undefined }).children(title)
				}),
			),
		),
	)

/** A table of contents entry: the section's id, its label, and 1 for an entry under a section. */
export type TocLink = readonly [id: string, label: string, depth?: 1]

/** The page's sections, with the one being read marked by a rail. */
export const OnThisPage = <M>(h: Html.H<M>, links: ReadonlyArray<TocLink>): View.Content<M> =>
	h.aside.attr("class", "on-this-page").children(
		h.h2.children("On this page"),
		h.nav.attrs({ "aria-label": "On this page", class: "toc" }).onMount(Scrollspy({})).children(
			links.map(([id, label, depth]) => h.a.key(id).attrs({ href: `#${id}`, class: depth === 1 ? "toc-sub" : undefined }).children(label)),
		),
	)

type Neighbor = { readonly href: string; readonly label: string } | undefined

/** A page's title row: its trail, the title with its Markdown actions and previous and next, and its lede. */
const DocHeader = <M>(
	h: Html.H<M>,
	options: {
		/** the page's path, for its Markdown twin */
		readonly path: string
		readonly trail: ReadonlyArray<{ readonly href?: string; readonly label: string }>
		readonly title: string
		readonly description: string
		readonly previous: Neighbor
		readonly next: Neighbor
	},
): View.Content<M> =>
	h.header.attr("class", "doc-heading").children(
		options.trail.length === 0 ? null : h.nav.attrs({ "aria-label": "Breadcrumb", class: "breadcrumbs", "data-copy-skip": "" }).children(
			options.trail.flatMap((crumb, i) => [
				i === 0 ? null : Icon(h, "right", 13),
				crumb.href === undefined ? h.span.children(crumb.label) : h.a.attr("href", crumb.href).children(crumb.label),
			]),
		),
		h.div.attr("class", "doc-title-row").children(
			h.h1.children(options.title),
			h.div.attrs({ class: "doc-actions", "data-copy-skip": "" }).children(
				PageActions(h, options.path),
				NeighborLink(h, options.previous, "Previous", "left"),
				NeighborLink(h, options.next, "Next", "right"),
			),
		),
		h.p.attr("class", "lede").children(options.description),
	)

const NeighborLink = <M>(h: Html.H<M>, neighbor: Neighbor, direction: string, icon: "left" | "right"): View.Content<M> =>
	neighbor === undefined
		? h.span.attrs({ class: "icon-button", "aria-disabled": "true" }).children(Icon(h, icon, 16))
		: h.a.attrs({ href: neighbor.href, class: "icon-button", "aria-label": `${direction}: ${neighbor.label}`, title: neighbor.label }).children(Icon(h, icon, 16))

export const pageNeighbors = (href: string): readonly [Neighbor, Neighbor] => {
	const index = docPages.findIndex((page) => page.href === href)
	return [docPages[index - 1], docPages[index + 1]]
}

export const Section = <M>(h: Html.H<M>, id: string, title: string, children: View.Children<M, never>): View.Content<M> =>
	h.section.attrs({ id, class: "doc-section" }).children(h.h2.children(title), ...children)

export const Code = <M>(h: Html.H<M>, source: string, label: string, lang = "ts"): View.Content<M> =>
	h.div.attr("class", "code-card").children(
		h.div.attr("class", "code-card-copy").children(CopyIcon(h, { key: source, props: { value: source, label: `Copy ${label}` } })),
		CodeLines(h, { lines: highlight(source), lang, numbers: false, label }),
	)

export const qualityLinks = [["totals", "Totals"], ["checks", "Checks"], ["pieces", "Every piece"]] as const

/** Loads the code-split modules the page of the component `slug` renders, so it hydrates as served. */
export const preloadComponentDocument = (slug: string): Promise<void> =>
	Promise.all([
		ComponentReference.preload(),
		QualityStrip.preload(),
		examplesOf(slug)?.demo === undefined ? preloadPreview(previewOf(slug)) : undefined,
		examplesOf(slug) === undefined ? undefined : Promise.all([ExampleBlock.preload(), preloadExamples(slug)]),
		contractOf(slug) === undefined ? undefined : ContractExample.preload(),
		hasKeyboard(slug) ? KeyboardTable.preload() : undefined,
	]).then(() => undefined)

/** Text with `code` spans. */
const inlineCode = <M>(h: Html.H<M>, text: string) =>
	text.split(/(`[^`]+`)/u).map((part) => (part.startsWith("`") && part.endsWith("`") ? h.code.children(part.slice(1, -1)) : part))

/** An example's heading id: `#example-sizes`. */
const exampleAnchor = (name: string) => `example-${name}`

/** When to use the piece, and the one to use instead: "Use Sheet instead when the content is long." */
const WhenToUse = <M>(h: Html.H<M>, item: CatalogItem): View.Content<M> | null => {
	const entry = Object.hasOwn(whenInstead, item.slug) ? whenInstead[item.slug] : undefined
	const other = entry === undefined ? undefined : componentOf(entry[0])
	if (entry === undefined || other === undefined) return null
	return Section(h, "when-to-use", "When to use", [
		h.p.children(`${item.description} Use `, h.a.attr("href", componentHref(other.slug)).children(other.title), ` instead when ${entry[1]}.`),
	])
}

export function ComponentDocument<M>(h: Html.H<M>, item: CatalogItem): View.Content<M> {
	const index = components.indexOf(item)
	const [previous, next] = [components[index - 1], components[index + 1]].map((neighbor): Neighbor =>
		neighbor === undefined ? undefined : { href: componentHref(neighbor.slug), label: neighbor.title })
	const category = categories.find(({ items }) => items.includes(item))
	const folder = examplesOf(item.slug)
	const contract = contractOf(item.slug)
	const notes = Object.hasOwn(accessibility, item.slug) ? accessibility[item.slug] : undefined
	const related = (category?.items ?? []).filter((other) => other !== item).slice(0, 6)
	const fallback = (result: { readonly _tag: string }) => h.p.attrs({ role: "status", class: "preview-wait" }).children(
		result._tag === "Failure" ? "Couldn’t load this part of the page. Reload to retry." : "Loading…",
	)
	const examples = folder?.examples ?? []
	return h.article.attrs({ class: "doc-page component-document", "data-copy-page": "" }).children(
		DocHeader(h, {
			path: componentHref(item.slug),
			trail: [{ href: componentIndex, label: "Components" }, { label: category?.title ?? "" }],
			title: item.title,
			description: item.description,
			previous,
			next,
		}),
		QualityStrip(h, { key: item.slug, props: { slug: item.slug }, fallback: () => h.div.attrs({ class: "quality-strip", hidden: "" }) }),
		h.section.attrs({ id: "preview", class: "doc-section doc-section--example", "aria-label": `${item.title} example`, ...prerenderedPreviewAttrs }).children(
			folder?.demo === undefined
				? Preview(h, { key: item.slug, props: { slug: previewOf(item.slug), item: item.slug } })
				: ExampleBlock(h, { key: folder.demo.file, props: { slug: item.slug, name: folder.demo.name }, fallback }),
		),
		item.slug === "themes"
			? h.p.attr("class", "inline-links").children(h.a.attrs({ href: "/themes/editor", class: "pill-link pill-link--primary" }).children("Make your own in the theme editor"))
			: null,
		WhenToUse(h, item),
		folder?.usage === undefined ? null : Section(h, "usage", "Usage", [usageSource(folder.usage)(h, { key: folder.usage, fallback })]),
		examples.length === 0 ? null : Section(h, "examples", "Examples", examples.map((example) =>
			h.div.key(example.file).attrs({ class: "doc-example", ...prerenderedPreviewAttrs }).children(
				h.h3.attrs({ id: exampleAnchor(example.name) }).children(
					h.a.attrs({ href: `#${exampleAnchor(example.name)}`, class: "heading-anchor" }).children(example.title),
				),
				example.description === undefined ? null : h.p.children(inlineCode(h, example.description)),
				ExampleBlock(h, { key: example.file, props: { slug: item.slug, name: example.name }, fallback }),
			))),
		documented.has(item.slug) ? ComponentReference(h, { key: `${item.slug}:api`, props: { slug: item.slug, part: "api" }, fallback }) : null,
		contract === undefined ? null : Section(h, "integration", "Wiring it to your app", [
			...contract.guidance.map((paragraph) => h.p.key(paragraph).children(paragraph)),
			ContractExample(h, { key: item.slug, props: { slug: contract.slug }, fallback }),
		]),
		!hasKeyboard(item.slug) && notes === undefined ? null : Section(h, "accessibility", "Keyboard and accessibility", [
			hasKeyboard(item.slug) ? KeyboardTable(h, { key: item.slug, props: { slug: item.slug }, fallback }) : null,
			notes === undefined ? null : h.ul.attr("class", "doc-list").children(notes.map((note) => h.li.key(note).children(inlineCode(h, note)))),
		]),
		ComponentReference(h, { key: `${item.slug}:install`, props: { slug: item.slug, part: "install" }, fallback }),
		Section(h, "source", "Source", [h.ul.attr("class", "source-files").children(item.sources.map((path) => h.li.key(path).children(
			h.a.attr("href", sourceHref(path)).children(Icon(h, "file", 14), h.span.children(path), Icon(h, "diagonal", 13)),
		)))]),
		related.length === 0 ? null : Section(h, "related", "Related", [h.ul.attr("class", "related-grid").children(related.map((other) =>
			h.li.key(other.slug).children(h.a.attrs({ href: componentHref(other.slug), class: "related-card" }).children(
				h.strong.children(other.title),
				h.span.children(other.description),
			))))]),
	)
}

export const componentLinks = (slug: string): ReadonlyArray<TocLink> => {
	const folder = examplesOf(slug)
	const examples = folder?.examples ?? []
	return [
		...(Object.hasOwn(whenInstead, slug) ? [["when-to-use", "When to use"] as const] : []),
		...(folder?.usage === undefined ? [] : [["usage", "Usage"] as const]),
		...(examples.length === 0 ? [] : [
			["examples", "Examples"] as const,
			...examples.map((example) => [exampleAnchor(example.name), example.title, 1] as const),
		]),
		...(documented.has(slug) ? [["api", "API reference"] as const] : []),
		...(contractOf(slug) === undefined ? [] : [["integration", "Wiring it to your app"] as const]),
		...(hasKeyboard(slug) || Object.hasOwn(accessibility, slug) ? [["accessibility", "Keyboard and accessibility"] as const] : []),
		["installation", "Installation"],
		["source", "Source"],
		["related", "Related"],
	]
}

export const DocsLayout = <M>(
	h: Html.H<M>, current: string, children: View.Children<M, never>, links: ReadonlyArray<TocLink> = [],
): View.Content<M> => h.div.attr("class", links.length === 0 ? "docs-layout docs-layout--wide" : "docs-layout").children(
	DocsSidebar(h, current),
	h.div.attr("class", "docs-content").children(children),
	links.length === 0 ? null : OnThisPage(h, links),
)

export const docNeighbors = pageNeighbors
export { DocHeader }
