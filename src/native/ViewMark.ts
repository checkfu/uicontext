import { Pressable } from "@effect/ui-native/kit/Pressable"
import type * as Native from "@effect/ui-native/Native"
import { layoutIcon, type OptionTone, type SavedView, type ViewIcon, type ViewMark, OptionTone as Tones, ViewIcon as Icons } from "../domain/Record.ts"
import { layoutNames } from "../ViewToolbar.core.ts"
import { viewIconPaths } from "../icons/paths.ts"
import { labels } from "../locale/labels.ts"
import { viewMarkLabels } from "../locale/en/viewMark.ts"
import { a11yState } from "./AccessibilityState.ts"
import { PathIcon } from "./Icon.ts"
import { type Theme, themed, themeOf, pressFeedback } from "./Theme.ts"

// View Mark on a phone: a saved view's icon in its color, or a dot for a color alone, and a picker
// with the icons, then the colors. The same marks as the browser's (../ViewMark.ts).
//
//   Chip(h, { label: view.label, icon: ViewMarkGlyph(h, view), ... })
//   ViewMarkPicker(h, { mark: markOf(view), onChange: (mark) => Msg.PickedMark({ mark }) })
//   ViewList(h, { label: "Issue views", views, onOpen: (id) => Msg.PressedView({ id }) })

const { t } = labels(viewMarkLabels)

/** Each color as this theme draws it. */
export const toneColor = (theme: Theme, tone: OptionTone): string => {
	const c = theme.color
	const colors: Record<OptionTone, string> = {
		gray: c.neutral, red: c.danger, orange: c.warning, yellow: c.caution, green: c.success, blue: c.info, indigo: c.done, purple: c.agent,
	}
	return colors[tone]
}

const styles = themed((t) => ({
	dot: { width: t.space.md, height: t.space.md, borderRadius: t.corner.pill },
	picker: { gap: t.space.md },
	heading: { ...t.type.meta, color: t.color.muted },
	row: { flexDirection: "row", flexWrap: "wrap", gap: t.space.xxs },
	button: { width: t.density.control, height: t.density.control, alignItems: "center", justifyContent: "center", borderRadius: t.corner.control, borderCurve: "continuous" },
	chosen: { backgroundColor: t.color.selected },
	swatch: { width: t.space.xl, height: t.space.xl, borderRadius: t.corner.pill, borderWidth: t.stroke.hairline, borderColor: t.color.lineStrong },
	swatchChosen: { borderWidth: t.stroke.focus, borderColor: t.color.fg },
	none: { ...t.type.control, color: t.color.faint },
	pressed: { backgroundColor: t.color.hover },
	item: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.listRow, paddingHorizontal: t.space.lg },
	itemPressed: { backgroundColor: t.color.pressed },
	lead: { width: t.space.xl, alignItems: "center" },
	name: { ...t.type.control, flex: 1, color: t.color.fg },
	meta: { ...t.type.meta, color: t.color.faint },
} as const))

/** A view's mark: its icon in its color, a dot for a color alone, or nothing for a view with neither. */
export const ViewMarkGlyph = <M>(h: Native.H<M>, mark: { readonly icon?: ViewIcon | null | undefined; readonly tone?: OptionTone | null | undefined }, size = 16) => {
	const theme = themeOf(h)
	const ink = mark.tone == null ? undefined : toneColor(theme, mark.tone)
	return mark.icon != null
		? PathIcon(h, viewIconPaths[mark.icon], { size, color: ink ?? theme.color.muted })
		: ink !== undefined
			? h.view.style({ ...styles(theme).dot, backgroundColor: ink }).prop("importantForAccessibility", "no")
			: null
}

export interface ViewMarkPickerOptions<M> {
	readonly mark: ViewMark
	/** the whole next mark: an icon or a color picked, or taken off (null) */
	readonly onChange: (mark: ViewMark) => M
}

/** The icons, then the colors: one press changes the view at once. */
export const ViewMarkPicker = <M>(h: Native.H<M>, options: ViewMarkPickerOptions<M>) => {
	const theme = themeOf(h)
	const s = styles(theme)
	const { mark } = options
	const radio = (key: string, label: string, checked: boolean, next: ViewMark, face: Native.NoTextInput<M, never>) =>
		Pressable(h, { onPress: options.onChange(next), props: { ...pressFeedback(s.pressed) } })
			.key(key)
			.style({ ...s.button, ...(checked ? s.chosen : {}) })
			.prop("role", "radio")
			.prop("accessibilityLabel", label)
			.prop("accessibilityState", a11yState({ checked }))
			.prop("testID", `view-mark-${key}`)
			.children(face)
	const ink = mark.tone == null ? theme.color.fg : toneColor(theme, mark.tone)
	return h.view.style(s.picker).children(
		h.text.style(s.heading).children(t(h, "viewMark.icon")),
		h.view.style(s.row).prop("role", "radiogroup").prop("accessibilityLabel", t(h, "viewMark.icon")).children(
			radio("icon-none", t(h, "viewMark.noIcon"), mark.icon === null, { ...mark, icon: null }, h.text.style(s.none).children("–")),
			Icons.literals.map((icon) =>
				radio(`icon-${icon}`, t(h, `viewMark.icon.${icon}`), mark.icon === icon, { ...mark, icon },
					PathIcon(h, viewIconPaths[icon], { size: 18, color: mark.icon === icon ? ink : theme.color.muted })),
			),
		),
		h.text.style(s.heading).children(t(h, "viewMark.color")),
		h.view.style(s.row).prop("role", "radiogroup").prop("accessibilityLabel", t(h, "viewMark.color")).children(
			radio("tone-none", t(h, "viewMark.noColor"), mark.tone === null, { ...mark, tone: null }, h.text.style(s.none).children("–")),
			Tones.literals.map((tone) =>
				radio(`tone-${tone}`, t(h, `viewMark.tone.${tone}`), mark.tone === tone, { ...mark, tone },
					h.view.style({ ...s.swatch, ...(mark.tone === tone ? s.swatchChosen : {}), backgroundColor: toneColor(theme, tone) })),
			),
		),
	)
}

export interface ViewListOptions<M> {
	/** what the views are, for the list's accessible name: "Issue views" */
	readonly label: string
	readonly views: ReadonlyArray<SavedView>
	readonly onOpen: (id: string) => M
}

/** Saved views as rows: each with its mark (its layout's icon when it has none), name, and who sees it and how. */
export const ViewList = <M>(h: Native.H<M>, options: ViewListOptions<M>) => {
	const theme = themeOf(h)
	const s = styles(theme)
	return h.view.prop("role", "list").prop("accessibilityLabel", options.label).children(
		options.views.map((v) => {
			const meta = `${t(h, v.shared === true ? "viewMark.shared" : "viewMark.yours")} · ${layoutNames[v.view.layout]}`
			return Pressable(h, { onPress: options.onOpen(v.id), props: { ...pressFeedback(s.itemPressed) } })
				.key(v.id)
				.style(s.item)
				.prop("role", "link")
				.prop("accessibilityLabel", `${v.label}, ${meta}`)
				.prop("testID", `view-${v.id}`)
				.children(
					h.view.style(s.lead).children(ViewMarkGlyph(h, { icon: v.icon ?? layoutIcon[v.view.layout], tone: v.tone ?? null }, 18)),
					h.text.style(s.name).prop("numberOfLines", 1).children(v.label),
					h.text.style(s.meta).prop("numberOfLines", 1).children(meta),
				)
		}),
	)
}
