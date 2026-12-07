import type { Html } from "effect/ui/html"
import { Schema } from "effect"
import { blockCategories, blocks } from "../../scripts/blocks.ts"
import { renamed } from "../../scripts/catalog.ts"
import { starters } from "../../scripts/starters.ts"
import { blockNative } from "../../scripts/hosts.ts"
import { hasTemplatePhone, NativeMark } from "./Phone.ts"
import { Icon } from "./icons.ts"
import { PageActions } from "./PageActions.ts"
import { whenAppearance } from "./appearance.ts"
import { sx } from "../../src/Sx.ts"
import { pill } from "./controls.ts"
import { catalog, heading } from "./blockStyles.ts"
import * as stylex from "@stylexjs/stylex"
import { catalogCard } from "./site.stylex.ts"

export const BlockSlug = Schema.Literals(Object.keys(blocks) as Array<keyof typeof blocks>)
export type BlockSlug = typeof BlockSlug.Type
export const blocksHref = "/blocks"
export const blockHref = (slug: string) => `${blocksHref}/${slug}`
/** A block by its slug, or by a slug it had before a merge: `/blocks/nav-bar` shows the header. */
export const blockOf = (slug: string) => {
	const current = Object.hasOwn(renamed, slug) ? renamed[slug]! : slug
	return Schema.is(BlockSlug)(current) ? { slug: current, ...blocks[current] } : undefined
}

export const StarterSlug = Schema.Literals(Object.keys(starters))
export type StarterSlug = typeof StarterSlug.Type
export const starterOf = (slug: string) => Schema.is(StarterSlug)(slug) ? { slug, ...starters[slug] } : undefined

/** A sample a template's preview can start from instead of its usual one. */
export const Fixture = Schema.Literals(["worst", "empty", "no-repos"])
export type Fixture = typeof Fixture.Type

/** The data a preview shows: the usual sample, or one of the template's other fixtures. */
export const PreviewData = Schema.Literals(["sample", "worst", "empty", "no-repos"])
export type PreviewData = typeof PreviewData.Type

const nativeMeta = stylex.create({ row: { display: "flex", alignItems: "center", gap: "0.5rem" } })

export type BlockEntry = { readonly title: string; readonly description: string; readonly screens?: ReadonlyArray<{ readonly path: string }> }

export const BlocksCatalog = <M>(h: Html.H<M>) => {
	const group = (id: string, title: string, entries: Record<string, BlockEntry>, priority = false, intro?: string) =>
		h.section.attrs({ "aria-labelledby": id, ...sx(catalog.group) }).children(
			h.div.attrs(sx(catalog.groupHeading)).children(h.h2.attrs({ id, ...sx(catalog.groupTitle) }).children(title), intro !== undefined && h.p.attrs(sx(catalog.groupIntro)).children(intro)),
			h.ul.attrs(sx(catalog.grid, priority && catalog.templates)).children(Object.entries(entries).map(([slug, entry], index) =>
				h.li.key(slug).children(
					h.a.attrs({
						...sx(catalog.card, catalogCard),
						href: blockHref(slug),
						"aria-labelledby": `${slug}-title`,
						"aria-describedby": `${slug}-description`,
					}).children(
						// Both screenshots are in the markup; CSS shows the one for the page's appearance.
						h.div.attrs(sx(catalog.image)).children((["light", "dark"] as const).map((appearance) => h.img.key(appearance).attrs({
							...sx(catalog.picture, whenAppearance[appearance]),
							src: `/previews/${slug}-${appearance}.webp`,
							alt: "", width: "864", height: "486", decoding: "async",
							loading: priority && index === 0 ? "eager" : "lazy",
						}))),
						h.div.attrs(sx(catalog.body)).children(
							h.h3.attrs({ id: `${slug}-title`, ...sx(catalog.title, priority && catalog.titleLarge) }).children(entry.title),
							Icon(h, "arrow", 16, catalog.arrow),
							h.p.attrs({ id: `${slug}-description`, ...sx(catalog.text) }).children(entry.description),
							(entry.screens !== undefined || Object.hasOwn(blockNative, slug) || hasTemplatePhone(slug)) && h.p.attrs(sx(catalog.text, catalog.meta, nativeMeta.row)).children(
								entry.screens !== undefined && `${entry.screens.length} ${entry.screens.length === 1 ? "screen" : "screens"}`,
								(Object.hasOwn(blockNative, slug) || hasTemplatePhone(slug)) && NativeMark(h),
							),
						),
					),
				),
			)),
		)
	return h.div.attrs(sx(catalog.shell, catalog.root)).children(
		h.header.attrs(sx(heading.intro)).children(
			h.div.attrs(sx(heading.text)).children(
				h.div.attrs(sx(heading.titleRow)).children(h.h1.attrs(sx(heading.title)).children("Blocks"), PageActions(h, blocksHref)),
				h.p.attrs(sx(heading.lede)).children("Start a product from a complete app, or drop a single screen into yours."),
			),
			h.div.attrs(sx(pill.row)).children(
				h.a.attrs({ href: "/docs/installation", ...sx(pill.root) }).children("Setup guide", Icon(h, "arrow", 15)),
				// shown on a phone only
				h.a.attrs({ href: "#individual-screens", ...sx(pill.root, catalog.jump) }).children("Individual screens", Icon(h, "arrow", 15, catalog.jumpIcon)),
			),
		),
		group("starters", "App templates", starters, true, "Whole apps with routes, sample data and agent tools. Swap in your backend and delete what you don’t need."),
		h.div.attrs({ id: "individual-screens", ...sx(catalog.screens) }).children(
			Object.entries(blockCategories).map(([category, { title, intro }]) =>
				group(`screens-${category}`, title, Object.fromEntries(Object.entries(blocks).filter(([, entry]) => entry.category === category)), false, intro)),
		),
	)
}
