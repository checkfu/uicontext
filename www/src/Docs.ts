import { Component } from "effect/ui"
import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import { CodeLines } from "./Code.ts"
import { contractOf } from "./ComponentContracts.ts"
import { categories, componentHref, componentIndex, componentOf, itemGuides, previewOf, sourceHref } from "./components.ts"
import type { CatalogItem } from "./components.ts"
import { CopyIcon } from "./Copy.ts"
import { examplesOf } from "./examples/index.ts"
import { preloadExamples, usageSource } from "./ExampleSource.ts"
import { documented } from "./generated/documented.ts"
import { highlight } from "./Highlight.ts"
import { Icon } from "./icons.ts"
import { Scrollspy } from "./Motion.ts"
import { whenInstead } from "../../scripts/catalog.ts"
import { multiHost } from "../../scripts/hosts.ts"
import { PageActions } from "./PageActions.ts"
import { Preview, preloadPreview } from "./Preview.ts"
import { prerenderedPreviewAttrs } from "./PreviewAttrs.ts"
import { kitPages } from "./pieces/Piece.ts"
import * as stylex from "@stylexjs/stylex"
import { type Style, sx } from "../../src/Sx.ts"
import { color, family, leading, motion } from "../../src/tokens.stylex.ts"
import { Paragraph, prose } from "./prose.ts"
import { waitAttrs } from "./stage.ts"

export const aiInterfacesHref = "/docs/ai-interfaces"
export const agentsHref = "/docs/agents"
export const testingHref = "/docs/testing"

const code = stylex.create({
	command: {
		minWidth: 0,
		display: "flex",
		alignItems: "center",
		justifyContent: "space-between",
		gap: "0.5rem",
		paddingTop: "0.25rem",
		paddingRight: "0.25rem",
		paddingBottom: "0.25rem",
		paddingLeft: "0.875rem",
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: "0.625rem",
		backgroundColor: color.raised,
	},
	commandText: { minWidth: 0, overflowWrap: "anywhere", color: color.fg, fontSize: "0.8125rem", lineHeight: leading.body },
	card: { position: "relative", borderWidth: 1, borderStyle: "solid", borderColor: color.line, borderRadius: "0.75rem", overflow: "hidden", backgroundColor: color.raised },
	// the copy button keeps the code's background around it, so a long line scrolling under it on a
	// phone fades out instead of running into the icon
	cardCopy: {
		position: "absolute",
		top: "0.375rem",
		right: "0.375rem",
		zIndex: 1,
		borderRadius: "0.5rem",
		backgroundColor: color.raised,
		boxShadow: `-0.75rem 0 0.75rem -0.125rem ${color.raised}`,
	},
	cardCode: { paddingRight: "2.5rem" },
})

/** "Native" before a native view's install line, leading to how an Effect UI Native app starts. */
export const NativeLabel = <M>(h: Html.H<M>) =>
	h.a.attrs({ href: nativeHref, title: "Renders native views through Fabric, in Expo or any React Native app.", ...sx(nativeLabel.root) }).children("Native")

/** Where the docs explain Effect UI Native once: the Installation section. */
export const nativeHref = "/docs/installation#native"

/** A one-line command with a copy button, for page headers. */
export const CommandBlock = <M>(h: Html.H<M>, value: string, accessibleName: string, style?: Style): View.Content<M> =>
	h.div.attrs(sx(code.command, style)).children(
		h.code.attrs({ translate: "no", ...sx(code.commandText) }).children(value),
		// keyed by its name too: a page may show one command twice
		CopyIcon(h, { key: `${accessibleName}: ${value}`, props: { value, label: accessibleName } }),
	)

const ExampleBlock = Component.lazy("ExampleBlock", () => import("./ExampleBlock.ts").then((m) => m.ExampleBlock))
export const ComponentReference = Component.lazy("ComponentReference", () => import("./Reference.ts").then((m) => m.ComponentReference))
const ContractExample = Component.lazy("ContractExample", () => import("./ContractExample.ts").then((m) => m.ContractExample))
const PieceNotes = Component.lazy("PieceNotes", () => import("./PieceNotes.ts").then((m) => m.PieceNotes))

const startPages = [
	{ href: "/docs", label: "Introduction" },
	{ href: "/docs/installation", label: "Installation" },
	{ href: nativeHref, label: "Effect UI Native" },
	{ href: "/docs/app", label: "Start an app" },
	{ href: "/docs/localization", label: "Localization" },
	{ href: "/docs/updating", label: "Updating" },
	{ href: aiInterfacesHref, label: "AI interfaces" },
	{ href: agentsHref, label: "Coding agents" },
	{ href: testingHref, label: "Testing" },
] as const
// listed in the sidebar with the canvas pieces
const canvasModel = { href: "/docs/canvas-model", label: "Canvas model" } as const

/** Every guide page, for search. */
export const docPages = [...startPages, canvasModel, { href: componentIndex, label: "Components" }] as const

const WIDE = "@media (max-width: 80rem)"
const MEDIUM = "@media (max-width: 70rem)"
const PHONE = "@media (max-width: 48rem)"
const HOVER = "@media (hover: hover) and (pointer: fine)"

const layout = stylex.create({
	root: {
		width: "min(100% - 2 * var(--gutter), var(--shell))",
		marginInline: "auto",
		display: { default: "grid", [PHONE]: "block" },
		gridTemplateColumns: { default: "15rem minmax(0, 1fr) 13rem", [WIDE]: "14rem minmax(0, 1fr) 11.5rem", [MEDIUM]: "13rem minmax(0, 1fr)" },
		columnGap: { default: "clamp(2rem, 4vw, 4rem)", [WIDE]: "2.5rem" },
		alignItems: "start",
	},
	wide: { gridTemplateColumns: { default: "15rem minmax(0, 1fr)", [WIDE]: "14rem minmax(0, 1fr)", [MEDIUM]: "13rem minmax(0, 1fr)" } },
	sidebar: {
		display: { default: null, [PHONE]: "none" },
		position: "sticky",
		top: "var(--header-offset)",
		height: "calc(100dvh - var(--header-offset))",
		overflow: "auto",
		overscrollBehavior: "contain",
		paddingTop: "1.75rem",
		paddingBottom: "2.5rem",
		paddingInlineEnd: "0.75rem",
		marginInlineStart: "-0.625rem",
		scrollbarWidth: "thin",
		scrollbarColor: `${color.line} transparent`,
		maskImage: "linear-gradient(to bottom, transparent, #000 1.25rem, #000 calc(100% - 2.5rem), transparent)",
	},
	content: { minWidth: 0, paddingTop: { default: "2.25rem", [PHONE]: "1.5rem" }, paddingBottom: "1rem" },
})

const nav = stylex.create({
	group: { display: "grid", marginBottom: "1.5rem" },
	heading: { paddingInline: "0.625rem", marginBottom: "0.25rem", fontSize: "0.75rem", fontWeight: 500, lineHeight: "1.75rem", color: color.muted },
	link: {
		display: "flex",
		alignItems: "center",
		minHeight: "1.875rem",
		paddingInline: "0.625rem",
		borderRadius: "0.4375rem",
		color: { default: color.muted, [HOVER]: { default: color.muted, ":hover": color.fg } },
		backgroundColor: { default: "transparent", [HOVER]: { default: "transparent", ":hover": color.hover } },
		fontSize: "0.84375rem",
		fontWeight: 400,
		textDecoration: "none",
		transitionProperty: "color, background-color",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
	},
	current: { color: color.fg, backgroundColor: color.selected, fontWeight: 500 },
	// in the phone menu sheet: thumb-sized rows
	sheetLink: { minHeight: "2.5rem", fontSize: "0.9375rem" },
})

export const DocsSidebar = <M>(h: Html.H<M>, current: string): View.Content<M> =>
	h.aside.attrs(sx(layout.sidebar)).children(DocsNav(h, current))

/** The documentation links, in the sidebar on wide screens and in the menu sheet on phones. */
export const DocsNav = <M>(h: Html.H<M>, current: string, sheet = false): View.Content<M> => {
	const link = (href: string, label: string) => {
		const here = current === href
		return h.a.key(href).attrs({ href, "aria-current": here ? "page" : undefined, ...sx(nav.link, sheet && nav.sheetLink, here && nav.current) }).children(label)
	}
	return h.nav.attrs({ "aria-label": "Documentation" }).children(
		h.div.attrs(sx(nav.group)).children(
			h.h2.attrs(sx(nav.heading)).children("Get started"),
			startPages.map(({ href, label }) => link(href, label)),
		),
		categories.map(({ id, title, items }) => {
			const shown = items.filter(({ slug }) => itemGuides[slug] === undefined)
			// a group whose pieces all have guides of their own shows nothing
			return shown.length === 0 ? null : h.div.key(id).attrs(sx(nav.group)).children(
				h.h2.attrs(sx(nav.heading)).children(title),
				title === "Canvas" ? link(canvasModel.href, canvasModel.label) : null,
				shown.map(({ slug, title }) => link(componentHref(slug), title)),
			)
		}),
	)
}

/** A table of contents entry: the section's id, its label, and 1 for an entry under a section. */
export type TocLink = readonly [id: string, label: string, depth?: 1]

const nativeLabel = stylex.create({
	root: {
		flexShrink: 0,
		color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		fontFamily: family.sans,
		fontSize: "0.75rem",
		fontWeight: 500,
		lineHeight: leading.solid,
		textDecorationLine: "underline",
		textDecorationColor: color.lineStrong,
		textUnderlineOffset: "0.2em",
		transitionProperty: "color",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
	},
})

// the install line and the source link, right under the lede
const install = stylex.create({
	row: { display: "flex", alignItems: "center", flexWrap: "wrap", rowGap: "0.5rem", columnGap: "1rem", maxWidth: "42rem" },
	source: {
		display: "inline-flex",
		alignItems: "center",
		gap: "0.25rem",
		borderRadius: "0.25rem",
		color: { default: color.muted, [HOVER]: { default: color.muted, ":hover": color.fg } },
		fontSize: "0.8125rem",
		fontWeight: 500,
		textDecoration: "none",
	},
	// its label over it, so the two install lines start at the same edge and keep their width
	native: { display: "grid", justifyItems: "start", gap: "0.375rem", maxWidth: "42rem" },
	// the live example sits right under the tabs that switch it
	preview: { gap: 0 },
})

const toc = stylex.create({
	root: { position: "sticky", top: "calc(var(--header-offset) + 2.25rem)", alignSelf: "start", display: { default: "grid", [MEDIUM]: "none" }, gap: "0.625rem" },
	heading: { fontSize: "0.75rem", fontWeight: 500, color: color.muted },
	list: {
		position: "relative",
		display: "grid",
		paddingInlineStart: "0.875rem",
		borderInlineStartWidth: 1,
		borderInlineStartStyle: "solid",
		borderInlineStartColor: color.line,
		// set here: a pseudo-element's style can't hold conditions
		"--rail-shown": { default: "0", ":is([data-rail])": "1" },
		// a one-pixel line stretched to the section's height (Scrollspy sets --rail-y and --rail-scale):
		// it moves and grows on the GPU
		"::before": {
			content: '""',
			position: "absolute",
			insetInlineStart: -1,
			top: 0,
			width: 1,
			height: 1,
			transformOrigin: "top",
			translate: "0 var(--rail-y, 0)",
			scale: "1 var(--rail-scale, 0)",
			backgroundColor: color.fg,
			opacity: "var(--rail-shown)",
			transitionProperty: "translate, scale, opacity",
			transitionDuration: `${motion.move}, ${motion.move}, 200ms`,
			transitionTimingFunction: `${motion.easeInOut}, ${motion.easeInOut}, ${motion.ease}`,
		},
	},
	link: {
		display: "block",
		paddingBlock: "0.3125rem",
		color: { default: color.muted, ":is([data-active])": color.fg, [HOVER]: { default: color.muted, ":is([data-active])": color.fg, ":hover": color.fg } },
		fontSize: "0.8125rem",
		lineHeight: leading.label,
		textDecoration: "none",
		transitionProperty: "color",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
	},
	sub: { paddingInlineStart: "0.75rem", fontSize: "0.78125rem" },
})

/** The page's sections, with the one being read marked by a rail. */
export const OnThisPage = <M>(h: Html.H<M>, links: ReadonlyArray<TocLink>): View.Content<M> =>
	h.aside.attrs(sx(toc.root)).children(
		h.h2.attrs(sx(toc.heading)).children("On this page"),
		h.nav.attrs({ "aria-label": "On this page", ...sx(toc.list) }).onMount(Scrollspy({})).children(
			links.map(([id, label, depth]) => h.a.key(id).attrs({ href: `#${id}`, ...sx(toc.link, depth === 1 && toc.sub) }).children(label)),
		),
	)

/** A page's title row: its trail, the title with its copy action, its lede, and what follows it. */
const DocHeader = <M>(
	h: Html.H<M>,
	options: {
		/** the page's path, for its Markdown twin */
		readonly path: string
		readonly trail: ReadonlyArray<{ readonly href?: string; readonly label: string }>
		readonly title: string
		readonly description: string
		/** under the lede: a component's "use X instead" line and its install command */
		readonly after?: View.Children<M, never>
	},
): View.Content<M> =>
	h.header.attrs(sx(prose.heading)).children(
		options.trail.length === 0 ? null : h.nav.attrs({ "aria-label": "Breadcrumb", "data-copy-skip": "", ...sx(prose.breadcrumbs) }).children(
			options.trail.flatMap((crumb, i) => [
				i === 0 ? null : h.span.attrs(sx(prose.crumbSeparator)).children(Icon(h, "right", 13)),
				crumb.href === undefined ? h.span.children(crumb.label) : h.a.attrs({ href: crumb.href, ...sx(prose.crumb) }).children(crumb.label),
			]),
		),
		h.div.attrs(sx(prose.titleRow)).children(
			h.h1.attrs(sx(prose.title)).children(options.title),
			h.div.attrs({ "data-copy-skip": "", ...sx(prose.actions) }).children(PageActions(h, options.path)),
		),
		h.p.attrs(sx(prose.lede)).children(options.description),
		...(options.after ?? []),
	)

export const Section = <M>(h: Html.H<M>, id: string, title: string, children: View.Children<M, never>): View.Content<M> =>
	h.section.attrs({ id, ...sx(prose.section) }).children(h.h2.attrs(sx(prose.sectionTitle)).children(title), ...children)

export const Code = <M>(h: Html.H<M>, source: string, label: string, lang = "ts"): View.Content<M> =>
	h.div.attrs(sx(code.card)).children(
		h.div.attrs(sx(code.cardCopy)).children(CopyIcon(h, { key: source, props: { value: source, label: `Copy ${label}` } })),
		CodeLines(h, { lines: highlight(source), lang, numbers: false, label, style: code.cardCode }),
	)

export const qualityLinks = [["totals", "Totals"], ["checks", "Checks"], ["pieces", "Every piece"]] as const

/** Loads the code-split modules the page of the component `slug` renders, so it hydrates as served. */
export const preloadComponentDocument = (slug: string): Promise<void> =>
	Promise.all([
		ComponentReference.preload(),
		examplesOf(slug)?.demo === undefined ? preloadPreview(previewOf(slug)) : undefined,
		examplesOf(slug) === undefined ? undefined : Promise.all([ExampleBlock.preload(), preloadExamples(slug)]),
		contractOf(slug) === undefined ? undefined : ContractExample.preload(),
		kitPages.has(slug) ? undefined : PieceNotes.preload(),
	]).then(() => undefined)

const exampleStyles = stylex.create({
	// an example under the Examples heading: its title, a sentence, then Preview and Code
	root: { display: "grid", gap: "0.5rem", minWidth: 0, scrollMarginTop: "calc(var(--header-offset) + 1rem)" },
	after: { marginTop: "2rem" },
	title: { margin: 0, scrollMarginTop: "calc(var(--header-offset) + 1.5rem)" },
	anchor: {
		color: "inherit",
		textDecoration: { default: "none", [HOVER]: { default: "none", ":hover": "underline" } },
		textDecorationColor: color.faint,
		textUnderlineOffset: "0.25em",
	},
})

/** An example's heading id: `#example-sizes`. */
const exampleAnchor = (name: string) => `example-${name}`

/** The piece to reach for instead, under the lede: "Use Sheet instead when the content is long." */
const Instead = <M>(h: Html.H<M>, item: CatalogItem): View.Content<M> | null => {
	const entry = Object.hasOwn(whenInstead, item.slug) ? whenInstead[item.slug] : undefined
	const other = entry === undefined ? undefined : componentOf(entry[0])
	if (entry === undefined || other === undefined) return null
	return h.p.attrs(sx(prose.instead)).children("Use ", h.a.attrs({ href: componentHref(other.slug), ...sx(prose.insteadLink) }).children(other.title), ` instead when ${entry[1]}.`)
}

export function ComponentDocument<M>(h: Html.H<M>, item: CatalogItem): View.Content<M> {
	const category = categories.find(({ items }) => items.includes(item))
	const folder = examplesOf(item.slug)
	const contract = contractOf(item.slug)
	const fallback = (result: { readonly _tag: string }) => h.p.attrs(waitAttrs()).children(
		result._tag === "Failure" ? "Couldn’t load this part of the page. Reload to retry." : "Loading…",
	)
	const examples = folder?.examples ?? []
	return h.article.attrs({ "data-copy-page": "", ...sx(prose.page, prose.componentPage) }).children(
		DocHeader(h, {
			path: componentHref(item.slug),
			trail: [{ href: componentIndex, label: "Components" }, category === undefined ? { label: "" } : { href: `${componentIndex}#${category.id}`, label: category.title }],
			title: item.title,
			description: item.description,
			after: item.nativeOnly !== undefined ? [
				h.p.attrs(sx(prose.instead)).children(item.nativeOnly),
				h.div.attrs({ id: "installation", ...sx(install.row) }).children(
					NativeLabel(h),
					ComponentReference(h, { key: `${item.slug}-native:install`, props: { slug: `${item.slug}-native`, part: "install" }, fallback }),
					h.a.attrs({ href: sourceHref(item.sources[0] ?? ""), "data-copy-skip": "", ...sx(install.source) }).children("Source", Icon(h, "diagonal", 13)),
				),
			] : [
				Instead(h, item),
				h.div.attrs({ id: "installation", ...sx(install.row) }).children(
					ComponentReference(h, { key: `${item.slug}:install`, props: { slug: item.slug, part: "install" }, fallback }),
					h.a.attrs({ href: sourceHref(item.sources[0] ?? ""), "data-copy-skip": "", ...sx(install.source) }).children("Source", Icon(h, "diagonal", 13)),
				),
				// a piece with a React Native view installs it by its own name
				multiHost[item.slug]?.views.native === undefined ? null : h.div.attrs(sx(install.native)).children(
					NativeLabel(h),
					ComponentReference(h, { key: `${item.slug}-native:install`, props: { slug: `${item.slug}-native`, part: "install" }, fallback }),
				),
			],
		}),
		h.section.attrs({ id: "preview", "aria-label": `${item.title} example`, ...prerenderedPreviewAttrs, ...sx(prose.section, install.preview) }).children(
			folder?.demo === undefined
				? Preview(h, { key: item.slug, props: { slug: previewOf(item.slug), item: item.slug, ...(item.nativeOnly === undefined ? {} : { nativeOnly: true }) } })
				: ExampleBlock(h, { key: folder.demo.file, props: { slug: item.slug, name: folder.demo.name, tools: true }, fallback }),
		),
		folder?.usage === undefined ? null : Section(h, "usage", "Usage", [usageSource(folder.usage)(h, { key: folder.usage, fallback })]),
		examples.length === 0 ? null : Section(h, "examples", "Examples", examples.map((example, i) =>
			h.div.key(example.file).attrs({ "data-doc-example": "", ...prerenderedPreviewAttrs, ...sx(exampleStyles.root, i > 0 && exampleStyles.after) }).children(
				h.h3.attrs({ id: exampleAnchor(example.name), ...sx(exampleStyles.title) }).children(
					h.a.attrs({ href: `#${exampleAnchor(example.name)}`, ...sx(exampleStyles.anchor) }).children(example.title),
				),
				example.description === undefined ? null : Paragraph(h, example.description),
				ExampleBlock(h, { key: example.file, props: { slug: item.slug, name: example.name }, fallback }),
			))),
		documented.has(item.slug) ? ComponentReference(h, { key: `${item.slug}:api`, props: { slug: item.slug, part: "api" }, fallback }) : null,
		contract === undefined ? null : Section(h, "integration", "Wiring it to your app", [
			...contract.guidance.map((paragraph) => h.p.key(paragraph).children(paragraph)),
			ContractExample(h, { key: item.slug, props: { slug: contract.slug }, fallback }),
		]),
		kitPages.has(item.slug) ? null : Section(h, "accessibility", "Keyboard and accessibility", [PieceNotes(h, { key: item.slug, props: { slug: item.slug }, fallback })]),
	)
}

export const componentLinks = (slug: string): ReadonlyArray<TocLink> => {
	const folder = examplesOf(slug)
	const examples = folder?.examples ?? []
	return [
		...(folder?.usage === undefined ? [] : [["usage", "Usage"] as const]),
		...(examples.length === 0 ? [] : [
			["examples", "Examples"] as const,
			...examples.map((example) => [exampleAnchor(example.name), example.title, 1] as const),
		]),
		...(documented.has(slug) ? [["api", "API reference"] as const] : []),
		...(contractOf(slug) === undefined ? [] : [["integration", "Wiring it to your app"] as const]),
		...(kitPages.has(slug) ? [] : [["accessibility", "Keyboard and accessibility"] as const]),
	]
}

export const DocsLayout = <M>(
	h: Html.H<M>, current: string, children: View.Children<M, never>, links: ReadonlyArray<TocLink> = [],
): View.Content<M> => h.div.attrs(sx(layout.root, links.length === 0 && layout.wide)).children(
	DocsSidebar(h, current),
	h.div.attrs(sx(layout.content)).children(children),
	links.length === 0 ? null : OnThisPage(h, links),
)

export { DocHeader }
