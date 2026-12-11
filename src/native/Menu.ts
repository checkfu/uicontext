import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { type FlatEntry, type MenuEntry, MenuLogic, MenuMessage, type MenuSubmenu, radioValue, searchFound } from "../Menu.core.ts"
import { Button } from "./Button.ts"
import { Icon, type IconName, iconPaths, PathIcon } from "./Icon.ts"
import { Sheet } from "./Sheet.ts"
import { type Glyph, GlyphView } from "./Glyph.ts"
import { themed, themeOf, pressFeedback } from "./Theme.ts"
import { a11yState } from "./AccessibilityState.ts"

// Menu on a phone: a button that opens its entries in a sheet from the bottom, where a thumb reaches
// them. Actions close it; checkbox and radio items leave it open to pick again (with `closeOnPick`, a
// radio pick closes it too); a submenu takes the sheet's place, with a row back up. With `search`, a field above the rows finds any item, a
// submenu's too. It takes the browser's props and emits the same events:
//
//   Menu(h, { props: { label: "Options", entries }, onEmit: { RequestedPick: ({ value }) => ... } })

const styles = themed((t) => ({
	rows: { marginHorizontal: -t.space.md },
	row: {
		flexDirection: "row",
		alignItems: "center",
		gap: t.space.md,
		minHeight: t.density.row,
		paddingHorizontal: t.space.md,
		paddingVertical: t.space.sm,
		borderRadius: t.corner.control,
		borderCurve: "continuous",
	},
	pressed: { backgroundColor: t.color.hover },
	disabled: { opacity: t.state.disabled },
	gutter: { width: 20, alignItems: "center" },
	text: { flex: 1, minWidth: 0, gap: t.space.xxs },
	label: { ...t.type.control, fontSize: t.font.lg, color: t.color.fg },
	danger: { color: t.color.danger },
	description: { ...t.type.meta, color: t.color.muted },
	heading: { ...t.type.meta, color: t.color.muted, paddingHorizontal: t.space.md, paddingTop: t.space.md, paddingBottom: t.space.xs },
	separator: { height: t.stroke.hairline, backgroundColor: t.color.line, marginVertical: t.space.xs, marginHorizontal: t.space.md },
	field: {
		flexDirection: "row",
		alignItems: "center",
		gap: t.space.sm,
		minHeight: t.density.control,
		paddingHorizontal: t.space.md,
		marginBottom: t.space.xs,
		borderWidth: t.stroke.control,
		borderColor: t.color.controlLine,
		borderRadius: t.corner.control,
		borderCurve: "continuous",
		backgroundColor: t.color.panel,
	},
	input: { ...t.type.body, fontSize: t.font.lg, lineHeight: undefined, flex: 1, minHeight: t.density.control, color: t.color.fg },
	empty: { ...t.type.body, color: t.color.muted, paddingVertical: t.space.md },
} as const))

export interface MenuRowsOptions<M> {
	/** a pick of a row's value: the radio row's value is `radioValue(group, value)` */
	readonly pick: (value: string, checked: boolean | undefined) => M | undefined
	/** a press on a submenu's row */
	readonly openSubmenu: (value: string) => M
}

/** Menu entries as rows in a sheet: the browser's entries, for a finger. */
export const menuRows = <M>(h: Native.H<M>, entries: ReadonlyArray<MenuEntry | FlatEntry>, options: MenuRowsOptions<M>) => {
	const t = themeOf(h)
	const s = styles(t)
	const gutter = entries.some((e) => e._tag === "Checkbox" || e._tag === "Radio")
	const row = (o: {
		readonly key: string
		readonly role: "menuitem" | "checkbox" | "radio"
		readonly label: string
		readonly description?: string | undefined
		readonly disabled?: boolean | undefined
		readonly checked?: boolean | undefined
		readonly glyph?: Glyph | undefined
		readonly danger?: boolean | undefined
		readonly submenu?: boolean | undefined
		readonly onPress: M | undefined
	}) =>
		// a disabled row has no handler and no feedback; its state says disabled itself, since Pressable's
		// own `disabled` would replace the state and drop whether a radio or checkbox row is checked
		Pressable(h, o.onPress === undefined || o.disabled === true ? {} : { onPress: o.onPress, props: pressFeedback(s.pressed) })
			.key(o.key)
			.style({ ...s.row, ...(o.disabled === true ? s.disabled : {}) })
			.prop("role", o.role)
			// the row's words as it shows them: its name, then the line under it
			.prop("accessibilityLabel", o.description === undefined ? o.label : `${o.label}, ${o.description}`)
			.prop("accessibilityState", a11yState({ disabled: o.disabled === true, ...(o.checked === undefined ? {} : { checked: o.checked }) }))
			.children(
				gutter && h.view.style(s.gutter).children(o.checked === true && Icon(h, "check", { size: 18, color: t.color.accent })),
				o.glyph !== undefined && h.view.prop("importantForAccessibility", "no-hide-descendants").children(GlyphView(h, o.glyph, 18)),
				h.view.style(s.text).children(
					h.text.style({ ...s.label, ...(o.danger === true ? s.danger : {}) }).prop("numberOfLines", 1).children(o.label),
					o.description !== undefined && h.text.style(s.description).children(o.description),
				),
				o.submenu === true && Icon(h, "forward", { size: 16, color: t.color.faint }),
			)
	return h.view.style(s.rows).children(
		...entries.map((entry, index): Native.NoTextInput<M> => {
			switch (entry._tag) {
				case "Item":
					return row({ key: entry.value, role: "menuitem", label: entry.label, description: entry.description, disabled: entry.disabled, glyph: entry.glyph, danger: entry.tone === "danger", onPress: options.pick(entry.value, undefined) })
				case "Checkbox":
					return row({ key: entry.value, role: "checkbox", label: entry.label, description: entry.description, disabled: entry.disabled, glyph: entry.glyph, checked: entry.checked, onPress: options.pick(entry.value, !entry.checked) })
				case "Radio":
					return (
						h.view.key(`radio:${entry.group}`).prop("role", "radiogroup").prop("accessibilityLabel", entry.label).children(
							entry.label !== undefined && h.text.style(s.heading).prop("role", "heading").children(entry.label),
							entry.options.map((option) =>
								row({
									key: option.value,
									role: "radio",
									label: option.label,
									description: option.description,
									disabled: option.disabled,
									glyph: option.glyph,
									checked: option.value === entry.value,
									onPress: options.pick(radioValue(entry.group, option.value), true),
								})
							),
						)
					)
				case "Separator":
					return h.view.key(`separator:${index}`).style(s.separator).prop("importantForAccessibility", "no")
				case "Label":
					return h.text.key(`label:${index}`).style(s.heading).prop("role", "heading").children(entry.label)
				case "Submenu":
					return row({ key: entry.value, role: "menuitem", label: entry.label, disabled: entry.disabled, glyph: entry.glyph, submenu: true, onPress: options.openSubmenu(entry.value) })
			}
		}),
	)
}

export const Menu = Native.component(MenuLogic).make({
	view: (h, model) => {
		const props = h.props
		const t = themeOf(h)
		const s = styles(t)
		const submenu = model.submenu === null ? undefined : props.entries.find((e): e is typeof MenuSubmenu.Type => e._tag === "Submenu" && e.value === model.submenu)
		// what the search finds, from every level; nothing typed shows the menu as it is
		const found = props.search !== undefined && model.query.trim() !== "" ? searchFound(props.entries, model.query.trim()) : undefined
		const iconOnly = props.iconOnly === true
		const icon = props.icon === "chevron"
			? PathIcon(h, "M3 4.75l3 3 3-3", { viewBox: 12, size: 14 })
			: props.icon !== undefined && Object.hasOwn(iconPaths, props.icon)
				? Icon(h, props.icon as IconName, { size: 18, color: t.color.fg })
				: h.text.style({ ...t.type.control, fontSize: t.font.lg, color: t.color.fg }).prop("importantForAccessibility", "no").children(props.icon ?? "⋯")
		return h.view.children(
			Button(h, {
				label: props.label,
				onPress: MenuMessage.RequestedOpenMenu(),
				size: props.size === "xs" ? "sm" : (props.size ?? "md"),
				emphasis: props.emphasis ?? "outline",
				...(iconOnly ? { iconOnly: true, icon } : {}),
				...(props.disabled === true ? { disabled: true } : {}),
			}),
			Sheet(h, {
				key: "menu",
				open: model.open,
				title: submenu?.label ?? props.title ?? props.label,
				onOpenChange: (open) => (open ? undefined : MenuMessage.RequestedCloseMenu()),
				children: [
					props.search !== undefined && submenu === undefined &&
						h.view.style(s.field).children(
							Icon(h, "search", { size: 16, color: t.color.muted }),
							h.input
								.key(`menu-search-${t.scheme}`)
								.style(s.input)
								.value(model.query)
								.placeholder(props.search.placeholder)
								.prop("placeholderTextColor", t.color.faint)
								.prop("selectionColor", t.color.accent)
								.prop("autoCapitalize", "none")
								.prop("autoCorrect", false)
								.prop("returnKeyType", "search")
								.prop("clearButtonMode", "while-editing")
								.prop("accessibilityLabel", props.search.placeholder)
								.prop("testID", "menu-search")
								.on("input", ({ value }) => MenuMessage.TypedMenuQuery({ query: value })),
						),
					submenu !== undefined &&
						Pressable(h, { onPress: MenuMessage.RequestedCloseSubmenu({ value: submenu.value }), props: { ...pressFeedback(s.pressed) } })
							.style({ ...s.row, marginHorizontal: -t.space.md })
							.prop("role", "button")
							.prop("accessibilityLabel", props.title ?? props.label)
							.children(Icon(h, "back", { size: 16, color: t.color.muted }), h.text.style({ ...s.label, color: t.color.muted }).children(props.title ?? props.label)),
					found !== undefined && found.length === 0 && h.text.style(s.empty).prop("accessibilityLiveRegion", "polite").children(props.search?.empty ?? ""),
					menuRows(h, found ?? (submenu?._tag === "Submenu" ? submenu.entries : props.entries), {
						pick: (value, checked) => MenuMessage.PickedMenuItem({ value, checked }),
						openSubmenu: (value) => MenuMessage.RequestedOpenSubmenu({ value }),
					}),
				],
			}),
		)
	},
})
