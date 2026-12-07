import { UiSchema } from "effect/ui"
import type { View } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { categories, componentHref, componentIndex, itemGuides } from "./components.ts"
import { Icon } from "./icons.ts"
import { PageActions } from "./PageActions.ts"
import { prose, withClass } from "./prose.ts"
import { sx } from "../../src/Sx.ts"

// The components index: every item with a page of its own, by group, filtered by a search. Items
// documented in a guide (setup, locale, themes) stay out: they aren't components.

const listed = categories
	.map((group) => ({ ...group, items: group.items.filter(({ slug }) => itemGuides[slug] === undefined) }))
	.filter(({ items }) => items.length > 0)
const total = listed.reduce((sum, { items }) => sum + items.length, 0)

const Message = UiSchema.TaggedEnum({
	Searched: { query: Schema.String },
})

export const Catalog = Html.component({
	name: "Catalog",
	model: Schema.Struct({ query: Schema.String }),
	message: Message,
}).make({
	init: () => ({ query: "" }),
	update: {
		Searched: ($, { query }) => $.evolve({ query }),
	},
	view: (h, { query }): View.Content<typeof Message.Type> => {
		const terms = query.toLowerCase().trim()
		const visible = listed
			.map((group) => ({
				...group,
				items: group.items.filter(({ slug, title, description }) => `${title} ${slug} ${description} ${group.title}`.toLowerCase().includes(terms)),
			}))
			.filter(({ items }) => items.length > 0)
		const count = visible.reduce((total, { items }) => total + items.length, 0)
		return h.article.attrs({ "data-copy-page": "", ...withClass(sx(prose.page, prose.widePage), "catalog-page") }).children(
			h.header.attrs(sx(prose.heading)).children(
				h.div.attrs(sx(prose.titleRow)).children(h.h1.attrs(sx(prose.title)).children("Components"), PageActions(h, componentIndex)),
				h.p.attrs(sx(prose.lede)).children(`${total} components, from buttons to data grids.`),
			),
			h.div.attrs({ class: "catalog-tools", "data-copy-skip": "" }).children(
				h.label.attr("class", "catalog-search").children(
					Icon(h, "search", 16),
					h.span.attr("class", "visually-hidden").children("Search components"),
					h.input.attrs({ id: "component-search", type: "search", placeholder: "Filter components…", autocomplete: "off" })
						.value(query).on("input", ({ value }) => Message.Searched({ query: value })),
				),
			),
			h.p.attrs({ class: "visually-hidden", role: "status" }).children(`${count} of ${total} components`),
			count === 0 ? h.p.attr("class", "catalog-empty").children("No components match that search.") : null,
			visible.map(({ id, title, items }) =>
				h.section.key(id).attrs({ id, class: "catalog-group", "aria-labelledby": `${id}-title` }).children(
					h.h2.attr("id", `${id}-title`).children(title, h.span.attr("class", "catalog-count").children(String(items.length))),
					h.ul.attr("class", "catalog-grid").children(
						items.map((item) => h.li.key(item.slug).children(
							h.a.attrs({ href: componentHref(item.slug), class: "catalog-card" }).children(
								h.strong.children(item.title),
								h.span.children(item.description),
							),
						)),
					),
				),
			),
		)
	},
})
