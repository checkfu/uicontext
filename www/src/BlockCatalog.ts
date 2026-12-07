import type { Html } from "effect/ui/html"
import { Schema } from "effect"
import { blockCategories, blocks } from "../../scripts/blocks.ts"
import { renamed } from "../../scripts/catalog.ts"
import { starters } from "../../scripts/starters.ts"
import { Icon } from "./icons.ts"
import { PageActions } from "./PageActions.ts"
import { whenAppearance } from "./appearance.ts"
import { sx } from "../../src/Sx.ts"
import { pill } from "./controls.ts"
import { withClass } from "./prose.ts"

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

export type BlockEntry = { readonly title: string; readonly description: string; readonly screens?: ReadonlyArray<{ readonly path: string }> }

export const BlocksCatalog = <M>(h: Html.H<M>) => {
	const group = (id: string, title: string, entries: Record<string, BlockEntry>, priority = false, intro?: string) =>
		h.section.attrs({ class: `blocks-group${priority ? " blocks-group--templates" : ""}`, "aria-labelledby": id }).children(
			h.div.attr("class", "blocks-group-heading").children(h.h2.attr("id", id).children(title), intro !== undefined && h.p.children(intro)),
			h.ul.attr("class", "blocks-grid").children(Object.entries(entries).map(([slug, entry], index) =>
				h.li.key(slug).children(
					h.a.attrs({
						class: "blocks-card",
						href: blockHref(slug),
						"aria-labelledby": `${slug}-title`,
						"aria-describedby": `${slug}-description`,
					}).children(
						// Both screenshots are in the markup; CSS shows the one for the page's appearance.
						h.div.attr("class", "blocks-card-image").children((["light", "dark"] as const).map((appearance) => h.img.key(appearance).attrs({
							...sx(whenAppearance[appearance]),
							src: `/previews/${slug}-${appearance}.webp`,
							alt: "", width: "864", height: "486", decoding: "async",
							loading: priority && index === 0 ? "eager" : "lazy",
						}))),
						h.div.attr("class", "blocks-card-body").children(
							h.h3.attr("id", `${slug}-title`).children(entry.title),
							Icon(h, "arrow", 16),
							h.p.attr("id", `${slug}-description`).children(entry.description),
							entry.screens !== undefined && h.p.attr("class", "blocks-card-meta").children(`${entry.screens.length} ${entry.screens.length === 1 ? "screen" : "screens"}`),
						),
					),
				),
			)),
		)
	return h.div.attr("class", "blocks-shell blocks-catalog").children(
		h.header.attr("class", "blocks-intro").children(
			h.div.attr("class", "doc-heading").children(
				h.div.attr("class", "doc-title-row").children(h.h1.children("Blocks"), PageActions(h, blocksHref)),
				h.p.children("Start a product from a complete app, or drop a single screen into yours."),
			),
			h.div.attrs(sx(pill.row)).children(
				h.a.attrs({ href: "/docs/installation", ...sx(pill.root) }).children("Setup guide", Icon(h, "arrow", 15)),
				// the class: shown on a phone only
				h.a.attrs({ href: "#individual-screens", ...withClass(sx(pill.root), "blocks-screen-jump") }).children("Individual screens", Icon(h, "arrow", 15)),
			),
		),
		group("starters", "App templates", starters, true, "Whole apps with routes, sample data and agent tools. Swap in your backend and delete what you don’t need."),
		h.div.attrs({ id: "individual-screens", class: "blocks-screens" }).children(
			Object.entries(blockCategories).map(([category, { title, intro }]) =>
				group(`screens-${category}`, title, Object.fromEntries(Object.entries(blocks).filter(([, entry]) => entry.category === category)), false, intro)),
		),
	)
}
