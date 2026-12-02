import { UiSchema } from "@effect/ui"
import type { View } from "@effect/ui"
import { Html } from "@effect/ui/html"
import { Schema } from "effect"
import { categories, componentHref, components } from "./components.ts"
import { Icon } from "./icons.ts"
import { TrackIndicator } from "./Motion.ts"

// The components index: every item as a card with a picture of its preview, filtered by group or by
// a search. The pictures are screenshots of each page's live example (scripts/capture-component-thumbs.ts).

const Message = UiSchema.TaggedEnum({
	Searched: { query: Schema.String },
	Filtered: { category: Schema.String },
})
const groups = [{ id: "all", title: "All" }, ...categories]

export const Catalog = Html.component({
	name: "Catalog",
	model: Schema.Struct({ query: Schema.String, category: Schema.String }),
	message: Message,
}).make({
	init: () => ({ query: "", category: "all" }),
	update: {
		Searched: ($, { query }) => $.evolve({ query }),
		Filtered: ($, { category }) => $.evolve({ category }),
	},
	view: (h, { query, category }): View.Content<typeof Message.Type> => {
		const terms = query.toLowerCase().trim()
		const visible = categories
			.filter(({ id }) => category === "all" || category === id)
			.map((group) => ({
				...group,
				items: group.items.filter(({ slug, title, description }) => `${title} ${slug} ${description} ${group.title}`.toLowerCase().includes(terms)),
			}))
			.filter(({ items }) => items.length > 0)
		const count = visible.reduce((total, { items }) => total + items.length, 0)
		return h.article.attrs({ class: "doc-page doc-page--wide catalog-page", "data-copy-page": "" }).children(
			h.header.attr("class", "doc-heading").children(
				h.div.attr("class", "doc-title-row").children(h.h1.children("Components")),
				h.p.attr("class", "lede").children(`${components.length} components, from buttons to data grids. Each installs as source you own.`),
			),
			h.div.attrs({ class: "catalog-tools", "data-copy-skip": "" }).children(
				h.label.attr("class", "catalog-search").children(
					Icon(h, "search", 16),
					h.span.attr("class", "visually-hidden").children("Search components"),
					h.input.attrs({ id: "component-search", type: "search", placeholder: "Filter components…", autocomplete: "off" })
						.value(query).on("input", ({ value }) => Message.Searched({ query: value })),
				),
				h.div.attrs({ class: "seg-tabs seg-tabs--scroll", role: "group", "aria-label": "Component group" }).onMount(TrackIndicator({})).children(
					groups.map(({ id, title }) => h.button.key(id).attrs({ type: "button", "aria-pressed": String(category === id) })
						.on("click", Message.Filtered({ category: id })).children(title)),
				),
			),
			h.p.attrs({ class: "visually-hidden", role: "status" }).children(`${count} of ${components.length} components`),
			count === 0 ? h.p.attr("class", "catalog-empty").children("No components match that search.") : null,
			visible.map(({ id, title, items }) =>
				h.section.key(id).attrs({ id, class: "catalog-group", "aria-labelledby": `${id}-title` }).children(
					h.h2.attr("id", `${id}-title`).children(title, h.span.attr("class", "catalog-count").children(String(items.length))),
					h.ul.attr("class", "catalog-grid").children(
						items.map((item) => h.li.key(item.slug).children(
							h.a.attrs({ href: componentHref(item.slug), class: "catalog-card" }).children(
								h.div.attrs({ class: "catalog-thumb", "aria-hidden": "true" }).children((["light", "dark"] as const).map((appearance) =>
									h.img.key(appearance).attrs({
										class: `when-${appearance}`,
										src: `/thumbs/${item.slug}-${appearance}.webp`,
										alt: "",
										width: "480",
										height: "300",
										loading: "lazy",
										decoding: "async",
									}))),
								h.div.attr("class", "catalog-card-body").children(
									h.strong.children(item.title),
									h.span.children(item.description),
								),
							),
						)),
					),
				),
			),
		)
	},
})
