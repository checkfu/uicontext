import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { type FlatEntry, type MenuEntry, MenuLogic, MenuMessage, type MenuSubmenu, radioValue } from "../Menu.core.ts"
import { Button } from "./Button.ts"
import { Icon, type IconName, iconPaths, PathIcon } from "./Icon.ts"
import { Sheet } from "./Sheet.ts"
import { themed, themeOf, pressFeedback } from "./Theme.ts"
import { a11yState } from "./AccessibilityState.ts"

// Menu on a phone: a button that opens its entries in a sheet from the bottom, where a thumb reaches
// them. Actions close it; checkbox and radio items leave it open to pick again; a submenu takes the
// sheet's place, with a row back up. It takes the browser's props and emits the same events:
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
	disabled: { opacity: 0.5 },
	gutter: { width: 20, alignItems: "center" },
	text: { flex: 1, minWidth: 0, gap: t.space.xxs },
	label: { ...t.type.control, fontSize: t.font.lg, color: t.color.fg },
	danger: { color: t.color.danger },
	description: { ...t.type.meta, color: t.color.muted },
	heading: { ...t.type.meta, color: t.color.muted, paddingHorizontal: t.space.md, paddingTop: t.space.md, paddingBottom: t.space.xs },
	separator: { height: t.stroke.hairline, backgroundColor: t.color.line, marginVertical: t.space.xs, marginHorizontal: t.space.md },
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
		readonly danger?: boolean
		readonly submenu?: boolean
		readonly onPress: M | undefined
	}) =>
		Pressable(h, { ...(o.onPress === undefined || o.disabled === true ? {} : { onPress: o.onPress }), props: { disabled: o.disabled === true, ...pressFeedback(s.pressed) } })
			.key(o.key)
			.style({ ...s.row, ...(o.disabled === true ? s.disabled : {}) })
			.prop("role", o.role)
			// the row's words as it shows them: its name, then the line under it
			.prop("accessibilityLabel", o.description === undefined ? o.label : `${o.label}, ${o.description}`)
			.prop("accessibilityState", a11yState({ disabled: o.disabled === true, ...(o.checked === undefined ? {} : { checked: o.checked }) }))
			.children(
				gutter && h.view.style(s.gutter).children(o.checked === true && Icon(h, "check", { size: 18, color: t.color.accent })),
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
					return row({ key: entry.value, role: "menuitem", label: entry.label, description: entry.description, disabled: entry.disabled, danger: entry.tone === "danger", onPress: options.pick(entry.value, undefined) })
				case "Checkbox":
					return row({ key: entry.value, role: "checkbox", label: entry.label, description: entry.description, disabled: entry.disabled, checked: entry.checked, onPress: options.pick(entry.value, !entry.checked) })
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
					return row({ key: entry.value, role: "menuitem", label: entry.label, disabled: entry.disabled, submenu: true, onPress: options.openSubmenu(entry.value) })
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
					submenu !== undefined &&
						Pressable(h, { onPress: MenuMessage.RequestedCloseSubmenu({ value: submenu.value }), props: { ...pressFeedback(s.pressed) } })
							.style({ ...s.row, marginHorizontal: -t.space.md })
							.prop("role", "button")
							.prop("accessibilityLabel", props.title ?? props.label)
							.children(Icon(h, "back", { size: 16, color: t.color.muted }), h.text.style({ ...s.label, color: t.color.muted }).children(props.title ?? props.label)),
					menuRows(h, submenu?._tag === "Submenu" ? submenu.entries : props.entries, {
						pick: (value, checked) => MenuMessage.PickedMenuItem({ value, checked }),
						openSubmenu: (value) => MenuMessage.RequestedOpenSubmenu({ value }),
					}),
				],
			}),
		)
	},
})
