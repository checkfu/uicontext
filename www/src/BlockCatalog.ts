import type { Html } from "@effect/ui/html"
import { Schema } from "effect"
import { blocks } from "../../scripts/blocks.ts"
import { starters } from "../../scripts/starters.ts"
import { Icon } from "./icons.ts"

export const BlockSlug = Schema.Literals(Object.keys(blocks) as Array<keyof typeof blocks>)
export type BlockSlug = typeof BlockSlug.Type
export const blocksHref = "/blocks"
export const blockHref = (slug: string) => `${blocksHref}/${slug}`
export const blockOf = (slug: string) => Schema.is(BlockSlug)(slug) ? { slug, ...blocks[slug] } : undefined

export const StarterSlug = Schema.Literals(Object.keys(starters) as Array<keyof typeof starters>)
export type StarterSlug = typeof StarterSlug.Type
export const starterOf = (slug: string) => Schema.is(StarterSlug)(slug) ? { slug, ...starters[slug] } : undefined

export type BlockEntry = { readonly title: string; readonly description: string }

export const BlocksCatalog = <M>(h: Html.H<M>) => {
	const group = (id: string, title: string, entries: Record<string, BlockEntry>, priority = false) =>
		h.section.attrs({ class: "blocks-group", "aria-labelledby": id }).children(
			h.h2.attr("id", id).children(title),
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
							class: `when-${appearance}`,
							src: `/previews/${slug}-${appearance}.webp`,
							alt: "", width: "864", height: "486", decoding: "async",
							loading: priority && index === 0 ? "eager" : "lazy",
						}))),
						h.div.attr("class", "blocks-card-body").children(
							h.h3.attr("id", `${slug}-title`).children(entry.title),
							Icon(h, "arrow", 16),
							h.p.attr("id", `${slug}-description`).children(entry.description),
						),
					),
				),
			)),
		)
	return h.div.attr("class", "blocks-shell blocks-catalog").children(
		h.header.attr("class", "blocks-intro").children(
			h.div.attr("class", "doc-heading").children(
				h.h1.children("Blocks"),
				h.p.children("Explore working app starters and individual screens built with Effect UI."),
			),
			h.div.attr("class", "inline-links").children(
				h.a.attrs({ class: "site-action site-action--secondary", href: "/docs/installation" }).children("Setup guide", Icon(h, "arrow", 15)),
				h.a.attrs({ class: "site-action blocks-screen-jump", href: "#individual-screens" }).children("Individual screens", Icon(h, "arrow", 15)),
			),
		),
		group("starters", "App starters", starters, true),
		group("individual-screens", "Individual screens", blocks),
	)
}
