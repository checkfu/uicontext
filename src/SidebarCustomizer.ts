import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Dialog, DialogBody } from "./Dialog.ts"
import { Select } from "./FormControls.ts"
import { labels } from "./Locale.ts"
import { sidebarCustomizerLabels } from "./locale/en/sidebarCustomizer.ts"
import { SortableList } from "./SortableList.ts"
import { sx } from "./Sx.ts"
import { color, font, space, weight } from "./tokens.stylex.ts"
import type { FrameSection } from "./frame.ts"
import { type LinkShow, orderedLinks, sectionKey, showOf, type SidebarLayout, withMove, withShow } from "./domain/SidebarLayout.ts"

export { arrangeSections, type BadgeStyle, type LinkShow, SidebarLayout } from "./domain/SidebarLayout.ts"

const { t } = labels(sidebarCustomizerLabels)

// SidebarCustomizer: a window where a person arranges their sidebar. Each section's links in their
// order (drag a row's grip, or press it and use the arrow keys), each with when it shows: always,
// only while it has a count, or never. On top, whether counts show as numbers or dots. The app owns
// the layout and stores what `onChange` hands back; AppFrame draws `arrangeSections(sections, layout)`
// with `badge: layout.badge`.
//
//   SidebarCustomizer(h, {
//     open: model.customizing,
//     onOpenChange: (open) => Msg.ToggledCustomize({ open }),
//     sections,
//     layout: model.layout,
//     onChange: (layout) => Msg.ChangedLayout({ layout }),
//   })

const styles = stylex.create({
	body: { display: "grid", gap: space.xl },
	row: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.md },
	rowLabel: { fontSize: font.base, color: color.fg },
	section: { display: "grid", gap: space.sm },
	heading: { margin: 0, fontSize: font.sm, fontWeight: weight.medium, color: color.faint },
	select: { inlineSize: "auto", maxInlineSize: "11rem" },
})

export interface SidebarCustomizerOptions<M> {
	readonly key?: string | undefined
	readonly open: boolean
	/** a request to open or close: Escape, the close button, a press beside the window */
	readonly onOpenChange: (open: boolean) => M | undefined
	/** the frame's sections, as the app lists them */
	readonly sections: ReadonlyArray<FrameSection>
	readonly layout: SidebarLayout
	/** the whole new layout, after one change */
	readonly onChange: (layout: SidebarLayout) => M
	/** the window's name; "Customize sidebar" by default */
	readonly title?: string | undefined
}

const SHOWS: ReadonlyArray<LinkShow> = ["always", "badged", "never"]

/** A window to put the sidebar's links in order and choose which show. */
export const SidebarCustomizer = <M>(h: Html.H<M>, options: SidebarCustomizerOptions<M>) => {
	const { layout, onChange } = options
	return Dialog(h, {
		key: options.key,
		open: options.open,
		onOpenChange: options.onOpenChange,
		title: options.title ?? t(h, "sidebarCustomizer.title"),
		size: "sm",
		children: DialogBody(h, h.div.attrs(sx(styles.body)).children(
			h.label.attrs(sx(styles.row)).children(
				h.span.attrs(sx(styles.rowLabel)).children(t(h, "sidebarCustomizer.countsAs")),
				Select(h, { size: "sm", style: styles.select })
					.value(layout.badge ?? "count")
					.on("change", ({ value }) => onChange({ ...layout, badge: value === "dot" ? "dot" : "count" }))
					.children(
						h.option.attrs({ value: "count" }).children(t(h, "sidebarCustomizer.number")),
						h.option.attrs({ value: "dot" }).children(t(h, "sidebarCustomizer.dot")),
					),
			),
			...options.sections.map((section, index) => {
				const links = orderedLinks(section, index, layout)
				const name = section.label ?? t(h, "sidebarCustomizer.top")
				return h.section.key(sectionKey(section, index)).attrs({ "aria-label": name, ...sx(styles.section) }).children(
					h.h3.attrs(sx(styles.heading)).children(name),
					SortableList(h, {
						key: `links:${sectionKey(section, index)}`,
						label: name,
						items: links.map((link) => ({
							id: link.id,
							label: link.label,
							meta: Select(h, { size: "sm", style: styles.select })
								.attrs({ "aria-label": t(h, "sidebarCustomizer.showLabel", { label: link.label }) })
								.value(showOf(layout, link.id))
								.on("change", ({ value }) => onChange(withShow(layout, link.id, SHOWS.find((s) => s === value) ?? "always")))
								.children(...SHOWS.map((show) => h.option.key(show).attrs({ value: show }).children(t(h, `sidebarCustomizer.${show}`)))),
						})),
						onReorder: (from, to) => onChange(withMove(layout, section, index, from, to)),
					}),
				)
			}),
		)),
	})
}
