import { Component } from "@effect/ui"
import type { View } from "@effect/ui"
import type { Html } from "@effect/ui/html"
import { CopyButton } from "../../src/CopyButton.ts"
import { contractOf } from "./ComponentContracts.ts"
import { categories, componentHref, componentIndex, components, installCommand, previewOf, sourceHref } from "./components.ts"
import type { CatalogItem } from "./components.ts"
import { Icon } from "./icons.ts"
import { Preview } from "./Preview.ts"
import { prerenderedPreviewAttrs } from "./PreviewAttrs.ts"

export const CommandBlock = <M>(h: Html.H<M>, value: string, accessibleName: string): View.Content<M> =>
	h.div.attr("class", "command-block").children(
		h.code.attr("translate", "no").children(value),
		CopyButton(h, { key: value, props: { value, label: "Copy", accessibleName } }),
	)

export const aiInterfacesHref = "/docs/ai-interfaces"

const docGroups = [
	{ href: "/docs", label: "Introduction" },
	{ href: "/docs/installation", label: "Installation" },
	{ href: aiInterfacesHref, label: "AI interfaces" },
	{ href: componentIndex, label: "Components" },
] as const

export const DocsSidebar = <M>(h: Html.H<M>, current: string): View.Content<M> =>
	h.aside.attr("class", "docs-sidebar").children(DocsNav(h, current))

/** The documentation links, in the sidebar on wide screens and in the menu sheet on phones. */
export const DocsNav = <M>(h: Html.H<M>, current: string): View.Content<M> =>
		h.nav.attr("aria-label", "Documentation").children(
			h.div.attr("class", "sidebar-group").children(
				h.h2.children("Get started"),
				docGroups.map(({ href, label }) => h.a.key(href).attrs({
					href, "aria-current": current === href ? "page" : undefined,
				}).children(label)),
			),
			categories.map(({ id, title, items }) =>
				h.div.key(id).attr("class", "sidebar-group").children(
					h.h2.children(title),
					items.map(({ slug, title }) => {
						const href = componentHref(slug)
						return h.a.key(slug).attrs({ href, "aria-current": href === current ? "page" : undefined }).children(title)
					}),
				),
			),
		)

export const OnThisPage = <M>(h: Html.H<M>, links: ReadonlyArray<readonly [string, string]>): View.Content<M> =>
	h.aside.attr("class", "on-this-page").children(
		h.nav.attr("aria-label", "On this page").children(
			h.h2.children("On this page"),
			links.map(([id, label]) => h.a.key(id).attr("href", `#${id}`).children(label)),
		),
	)

const setup = [
	["effect-ui", "Pin Effect UI", "Use the Effect UI snapshot the registry installs. Its exact version and overrides are recorded in package.json."],
	["stylex", "Configure StyleX", "Add the StyleX plugin to your app’s build and import a base stylesheet at your entry point."],
	["typescript", "Set up TypeScript", "Enable strict and exactOptionalPropertyTypes. Include ES2023 or newer and DOM in your library types."],
] as const

const usage: Readonly<Record<string, string>> = {
	button: 'import { Button } from "./ui/uicontext/button.ts"\n\nButton(h, { variant: "outline" }).children("Save changes")',
	"form-controls": 'import { FormField, Input } from "./ui/uicontext/components/FormControls.ts"\n\nFormField(h, { id: "project", label: "Project name" }, (attrs) => [\n  Input(h).attrs({ ...attrs, name: "project", required: "" }),\n])',
	"data-table": 'import { DataTable } from "./ui/uicontext/components/DataTable.ts"\n\nDataTable(h, {\n  rows,\n  rowKey: (row) => row.id,\n  empty: "No records yet.",\n  columns: [{ key: "name", heading: "Name", cell: (row) => row.name }],\n})',
	"copy-button": 'import { CopyButton } from "./ui/uicontext/components/CopyButton.ts"\n\nCopyButton(h, { props: { value: "workflow.run", label: "Copy" } })',
}

export function Intro<M>(h: Html.H<M>): View.Content<M> {
	return h.article.attr("class", "doc-page").children(
		h.header.attr("class", "doc-heading").children(
			h.h1.children("Introduction"),
			h.p.children("UiContext is a source registry for building apps with Effect UI and StyleX."),
		),
		h.section.attr("id", "how-it-works").children(
			h.h2.children("How it works"),
			h.p.children("Choose a component, run its install command, and import the files copied into your app. Every item includes the local source it depends on."),
			CommandBlock(h, installCommand("button"), "Copy the button install command"),
		),
		h.section.attr("id", "what-you-get").children(
			h.h2.children("What’s in the registry"),
			h.p.children("Forms, application shells, record views, editors, and agent interfaces. App code owns the data and actions these components display."),
			h.div.attr("class", "inline-links").children(
				h.a.attrs({ href: "/docs/installation", class: "site-action site-action--primary" }).children("Installation", Icon(h, "arrow", 14)),
				h.a.attrs({ href: componentIndex, class: "site-action site-action--secondary" }).children("Browse components"),
				h.a.attrs({ href: aiInterfacesHref, class: "site-action site-action--secondary" }).children("Build AI interfaces"),
			),
		),
	)
}

export function Installation<M>(h: Html.H<M>): View.Content<M> {
	return h.article.attr("class", "doc-page").children(
		h.header.attr("class", "doc-heading").children(
			h.h1.children("Installation"),
			h.p.children("Set up Effect UI and StyleX in your app, then run the install command for a component."),
		),
		h.section.attr("id", "add-a-component").children(
			h.h2.children("Add a component"),
			CommandBlock(h, installCommand("form-controls"), "Copy the form controls install command"),
			h.p.children("Registry items install under ", h.code.children("src/ui/uicontext/components/"), ". The original ", h.code.children("button"), " item installs at ", h.code.children("src/ui/uicontext/button.ts"), "."),
			h.p.children("Append ", h.code.children("#<commit-sha>"), " to the item name to pin the source closure to a revision."),
		),
		setup.map(([id, title, description]) => h.section.key(id).attr("id", id).children(
			h.h2.children(title),
			h.p.children(description),
			id === "effect-ui" ? h.a.attr("href", sourceHref("package.json")).children("View the pinned dependencies")
				: id === "stylex" ? h.a.attr("href", "https://stylexjs.com/docs/learn/installation/vite/").children("StyleX setup for Vite") : null,
		)),
		h.section.attr("id", "bun-workspaces").children(
			h.h2.children("Bun workspaces"),
			h.p.children("For items that use ", h.code.children("@effect/ui-kit"), ", set a root package override for ", h.code.children("@effect/ui"), " to the registry’s pinned snapshot."),
			h.a.attr("href", sourceHref("README.md") + "#app-setup").children("View the override"),
		),
		h.section.attr("id", "full-registry").children(
			h.h2.children("Install the full registry"),
			CommandBlock(h, installCommand("all"), "Copy the full registry install command"),
		),
	)
}

export const installationLinks = [
	["add-a-component", "Add a component"],
	...setup.map(([id, title]) => [id, title] as const),
	["bun-workspaces", "Bun workspaces"],
	["full-registry", "Full registry"],
] as const

const ContractExample = Component.lazy("ContractExample", () =>
	import("./ContractExample.ts").then(({ ContractExample }) => ContractExample),
)

/** Loads the code-split modules the page of the component `slug` renders beyond its preview. */
export const preloadComponentDocument = (slug: string): Promise<void> =>
	contractOf(slug) === undefined ? Promise.resolve() : ContractExample.preload()

export function ComponentDocument<M>(h: Html.H<M>, item: CatalogItem): View.Content<M> {
	const index = components.indexOf(item)
	const neighbors = [components[index - 1], components[index + 1]]
	const sample = Object.hasOwn(usage, item.slug) ? usage[item.slug] : undefined
	const contract = contractOf(item.slug)
	return h.article.attr("class", "doc-page component-document").children(
		h.header.attr("class", "doc-heading").children(
			h.nav.attrs({ "aria-label": "Breadcrumb", class: "breadcrumbs" }).children(
				h.a.attr("href", componentIndex).children("Components"),
				h.span.attrs({ "aria-hidden": "true" }).children("/"),
				h.span.children(item.title),
			),
			h.h1.children(item.title),
			h.p.children(item.description),
		),
		h.section.attrs({ id: "preview", "aria-label": "Live preview", ...prerenderedPreviewAttrs }).children(
			Preview(h, {
				key: item.slug,
				props: { slug: previewOf(item.slug), item: item.slug },
			}),
		),
		h.section.attr("id", "installation").children(
			h.h2.children("Installation"),
			CommandBlock(h, installCommand(item.slug), `Copy install command for ${item.title}`),
		),
		contract === undefined ? null : h.section.attr("id", "integration").children(
			h.h2.children("Integration"),
			contract.guidance.map((paragraph) => h.p.key(paragraph).children(paragraph)),
			CommandBlock(h, `bun run test:consumer --case ${contract.fixture} --keep`, "Copy the example verification command"),
			h.p.children("Run this from the UiContext checkout. From the temporary app it prints, run ",
				h.code.children("bunx vite"), " to open it."),
			ContractExample(h, { key: item.slug, props: { slug: contract.slug } }),
		),
		sample === undefined ? null : h.section.attr("id", "usage").children(
			h.h2.children("Usage"),
			h.pre.attr("class", "code-sample").children(h.code.attr("translate", "no").children(sample)),
		),
		h.section.attr("id", "source").children(
			h.h2.children("Source"),
			h.ul.attr("class", "source-files").children(item.sources.map((path) => h.li.key(path).children(
				h.a.attr("href", sourceHref(path)).children(path, Icon(h, "diagonal", 13)),
			))),
		),
		h.nav.attrs({ class: "doc-neighbors", "aria-label": "Adjacent components" }).children(
			neighbors.map((neighbor) => neighbor === undefined ? h.span : h.a.key(neighbor.slug).attr("href", componentHref(neighbor.slug)).children(neighbor.title)),
		),
	)
}

export const componentLinks = (slug: string): ReadonlyArray<readonly [string, string]> => [
	["preview", "Preview"],
	["installation", "Installation"],
	...(contractOf(slug) === undefined ? [] : [["integration", "Integration"]] as const),
	...(Object.hasOwn(usage, slug) ? [["usage", "Usage"]] as const : []),
	["source", "Source"],
]

export const DocsLayout = <M>(
	h: Html.H<M>, current: string, children: View.Children<M, never>, links: ReadonlyArray<readonly [string, string]> = [],
): View.Content<M> => h.div.attr("class", links.length === 0 ? "docs-layout docs-layout--wide" : "docs-layout").children(
	DocsSidebar(h, current),
	h.div.attr("class", "docs-content").children(children),
	links.length === 0 ? null : OnThisPage(h, links),
)
