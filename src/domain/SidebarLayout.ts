import { Schema } from "effect"

// How a person arranged their sidebar, with no host: which links show (always, only with a count, or
// never), their order in each section, and whether counts show as numbers or dots. The app stores it
// per person; `arrangeSections` applies it to the frame's sections before they're drawn.

/** When a link shows: always, only while it has a count, or never. */
export const LinkShow = /* @__PURE__ */ Schema.Literals(["always", "badged", "never"])
export type LinkShow = typeof LinkShow.Type

/** How a link's count shows: the number, or a dot. */
export const BadgeStyle = /* @__PURE__ */ Schema.Literals(["count", "dot"])
export type BadgeStyle = typeof BadgeStyle.Type

export const SidebarLayout = /* @__PURE__ */ Schema.Struct({
	badge: Schema.optional(BadgeStyle),
	/** link ids in the person's order, by section key; links not listed keep their place after them */
	order: Schema.optional(Schema.Record(Schema.String, Schema.Array(Schema.String))),
	/** when each link shows, by id; "always" when not listed */
	show: Schema.optional(Schema.Record(Schema.String, LinkShow)),
})
export type SidebarLayout = typeof SidebarLayout.Type

interface Link {
	readonly id: string
	readonly count?: number | undefined
}
interface Section<L extends Link> {
	readonly id?: string | undefined
	readonly label?: string | undefined
	readonly items: ReadonlyArray<L>
}

/** A section's key in a layout: its id, else its label, else its place. */
export const sectionKey = (section: { readonly id?: string | undefined; readonly label?: string | undefined }, index: number) =>
	section.id ?? section.label ?? `section-${index}`

/** When a link shows. */
export const showOf = (layout: SidebarLayout, id: string): LinkShow => layout.show?.[id] ?? "always"

/** A section's links in the person's order: the ones they placed first, then the rest as the app lists them. */
export const orderedLinks = <L extends Link>(section: Section<L>, index: number, layout: SidebarLayout): ReadonlyArray<L> => {
	const order = layout.order?.[sectionKey(section, index)]
	if (order === undefined) return section.items
	const byId = new Map(section.items.map((l) => [l.id, l]))
	const placed = order.flatMap((id) => byId.get(id) ?? [])
	return [...placed, ...section.items.filter((l) => !order.includes(l.id))]
}

/** Whether a link shows now: "badged" ones only while their count is above zero. */
export const isShown = (layout: SidebarLayout, link: Link) => {
	const show = showOf(layout, link.id)
	return show === "always" || (show === "badged" && (link.count ?? 0) > 0)
}

/** The sections as the person arranged them: in their order, without the links they hid. Empty sections go. */
export const arrangeSections = <L extends Link, S extends Section<L>>(sections: ReadonlyArray<S>, layout: SidebarLayout): ReadonlyArray<S> =>
	sections.flatMap((section, index) => {
		const items = orderedLinks(section, index, layout).filter((l) => isShown(layout, l))
		return items.length === 0 && section.items.length > 0 ? [] : [{ ...section, items }]
	})

/** The layout with one link's showing changed. */
export const withShow = (layout: SidebarLayout, id: string, show: LinkShow): SidebarLayout => ({ ...layout, show: { ...layout.show, [id]: show } })

/** The layout with one section's link at `from` moved to `to`, both in the person's order. */
export const withMove = <L extends Link>(layout: SidebarLayout, section: Section<L>, index: number, from: number, to: number): SidebarLayout => {
	const ids = orderedLinks(section, index, layout).map((l) => l.id)
	if (from === to || from < 0 || from >= ids.length || to < 0 || to >= ids.length) return layout
	const [moved] = ids.splice(from, 1)
	ids.splice(to, 0, moved!)
	return { ...layout, order: { ...layout.order, [sectionKey(section, index)]: ids } }
}

/** The layout after a frame's drag: `item` dropped before `before` (or last) in the section with id `section`. */
export const withDrop = <L extends Link>(layout: SidebarLayout, sections: ReadonlyArray<Section<L>>, move: { readonly section: string; readonly item: string; readonly before: string | null }): SidebarLayout => {
	const index = sections.findIndex((s) => s.id === move.section)
	if (index === -1) return layout
	const ids = orderedLinks(sections[index]!, index, layout).map((l) => l.id)
	const from = ids.indexOf(move.item)
	const at = move.before === null ? ids.length : ids.indexOf(move.before)
	if (from === -1 || at === -1) return layout
	return withMove(layout, sections[index]!, index, from, at > from ? at - 1 : at)
}
