import type * as Native from "@effect/ui-native/Native"
import type { FrameSection } from "../frame.ts"
import { type LinkShow, orderedLinks, sectionKey, showOf, type SidebarLayout, withMove, withShow } from "../domain/SidebarLayout.ts"
import { labels } from "../locale/labels.ts"
import { sidebarCustomizerLabels } from "../locale/en/sidebarCustomizer.ts"
import { Button } from "./Button.ts"
import { PathIcon } from "./Icon.ts"
import { SegmentedControl } from "./SegmentedControl.ts"
import { Sheet } from "./Sheet.ts"
import { themed, themeOf } from "./Theme.ts"

export { arrangeSections, type BadgeStyle, type LinkShow, SidebarLayout } from "../domain/SidebarLayout.ts"

const { t } = labels(sidebarCustomizerLabels)

// The sidebar's arrangement on a phone: a sheet with the same layout as the browser's window. Each
// link has its showing (Show, With a count, Hide) and arrows to move it within its section; on top,
// whether counts show as numbers or dots. The app owns the layout and stores what `onChange` hands back.

const styles = themed((t) => ({
	body: { gap: t.space.xl },
	row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: t.space.md },
	rowLabel: { ...t.type.body, color: t.color.fg, flex: 1 },
	section: { gap: t.space.sm },
	heading: { ...t.type.meta, fontWeight: t.weight.medium, color: t.color.faint },
	card: { backgroundColor: t.color.panel, borderRadius: t.corner.card, borderCurve: "continuous", borderWidth: t.stroke.hairline, borderColor: t.color.line },
	link: { gap: t.space.sm, paddingHorizontal: t.space.lg, paddingVertical: t.space.md },
	linkLine: { borderTopWidth: t.stroke.hairline, borderColor: t.color.line },
	linkLabel: { ...t.type.body, fontWeight: t.weight.medium, color: t.color.fg, flex: 1 },
	linkHidden: { color: t.color.faint },
	arrows: { flexDirection: "row", gap: t.space.xxs },
} as const))

export interface SidebarCustomizerOptions<M> {
	readonly key?: string | undefined
	readonly open: boolean
	readonly onOpenChange: (open: boolean) => M | undefined
	/** the frame's sections, as the app lists them */
	readonly sections: ReadonlyArray<FrameSection>
	readonly layout: SidebarLayout
	/** the whole new layout, after one change */
	readonly onChange: (layout: SidebarLayout) => M
	/** the sheet's name; "Customize sidebar" by default */
	readonly title?: string | undefined
}

const SHOWS: ReadonlyArray<LinkShow> = ["always", "badged", "never"]
const UP = "M6 15l6-6 6 6"
const DOWN = "M6 9l6 6 6-6"

/** A sheet to put the drawer's links in order and choose which show. */
export const SidebarCustomizer = <M>(h: Native.H<M>, options: SidebarCustomizerOptions<M>) => {
	const theme = themeOf(h)
	const s = styles(theme)
	const { layout, onChange } = options
	return Sheet(h, {
		...(options.key === undefined ? {} : { key: options.key }),
		open: options.open,
		size: "lg",
		title: options.title ?? t(h, "sidebarCustomizer.title"),
		onOpenChange: options.onOpenChange,
		children: h.view.style(s.body).children(
			h.view.style(s.row).children(
				h.text.style(s.rowLabel).children(t(h, "sidebarCustomizer.countsAs")),
				SegmentedControl(h, {
					label: t(h, "sidebarCustomizer.countsAs"),
					size: "sm",
					value: layout.badge ?? "count",
					options: [{ value: "count", label: t(h, "sidebarCustomizer.number") }, { value: "dot", label: t(h, "sidebarCustomizer.dot") }],
					onChange: (value) => onChange({ ...layout, badge: value === "dot" ? "dot" : "count" }),
				}),
			),
			...options.sections.map((section, index) => {
				const links = orderedLinks(section, index, layout)
				const name = section.label ?? t(h, "sidebarCustomizer.top")
				return h.view.key(sectionKey(section, index)).style(s.section).children(
					h.text.style(s.heading).prop("role", "heading").children(name),
					h.view.style(s.card).children(
						...links.map((link, at) => {
							const show = showOf(layout, link.id)
							return h.view.key(link.id).style({ ...s.link, ...(at > 0 ? s.linkLine : {}) }).children(
								h.view.style(s.row).children(
									h.text.style({ ...s.linkLabel, ...(show === "never" ? s.linkHidden : {}) }).prop("numberOfLines", 1).children(link.label),
									h.view.style(s.arrows).children(
										Button(h, { label: t(h, "sidebarCustomizer.moveUp", { label: link.label }), iconOnly: true, emphasis: "ghost", size: "sm", disabled: at === 0, icon: PathIcon(h, UP, { size: 16, color: theme.color.muted }), onPress: onChange(withMove(layout, section, index, at, at - 1)), testID: `up-${link.id}` }),
										Button(h, { label: t(h, "sidebarCustomizer.moveDown", { label: link.label }), iconOnly: true, emphasis: "ghost", size: "sm", disabled: at === links.length - 1, icon: PathIcon(h, DOWN, { size: 16, color: theme.color.muted }), onPress: onChange(withMove(layout, section, index, at, at + 1)), testID: `down-${link.id}` }),
									),
								),
								SegmentedControl(h, {
									key: `show:${link.id}`,
									label: t(h, "sidebarCustomizer.showLabel", { label: link.label }),
									size: "sm",
									fullWidth: true,
									value: show,
									options: SHOWS.map((value) => ({ value, label: t(h, `sidebarCustomizer.${value}`) })),
									onChange: (value) => onChange(withShow(layout, link.id, SHOWS.find((v) => v === value) ?? "always")),
									testID: `show-${link.id}`,
								}),
							)
						}),
					),
				)
			}),
		),
	})
}
