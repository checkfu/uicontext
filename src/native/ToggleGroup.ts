import { Pressable } from "@effect/ui-native/kit/Pressable"
import type * as Native from "@effect/ui-native/Native"
import type { View } from "effect/ui"
import { themed, themeOf, pressFeedback, nested } from "./Theme.ts"

// ToggleGroup on a phone: a row of buttons that stay pressed and share one value, such as Bold,
// Italic and Underline. With `multiple` any number can be on; without it, at most one, and pressing
// it again turns it off. Each button reads as selected while on.
//
//   ToggleGroup(h, { label: "Text style", multiple: true, value: model.marks,
//     items: [{ value: "bold", label: "Bold" }, ...], onChange: (marks) => Msg.ChangedMarks({ marks }) })

export interface ToggleGroupItem<M> {
	readonly value: string
	/** The button's name; shown unless the item has an icon and the group is `iconOnly`. */
	readonly label: string
	/** An icon before the label, or in its place with `iconOnly`. */
	readonly icon?: View.Content<M> | undefined
	/** Shown in the hint and announced: "mod+b". A phone has no keys, so it isn't drawn. */
	readonly shortcut?: string | undefined
	readonly disabled?: boolean | undefined
}

export interface ToggleGroupOptions<M> {
	/** Names the group among others in the same view; needed for more than one. */
	readonly key?: string | undefined
	/** The group's accessible name: "Text style", "Columns". */
	readonly label: string
	readonly items: ReadonlyArray<ToggleGroupItem<M>>
	/** The pressed items' values. The caller keeps them. */
	readonly value: ReadonlyArray<string>
	/** What a press asks for: the values to store and pass back as `value`. */
	readonly onChange: (value: ReadonlyArray<string>) => M
	/** Any number on at once; at most one by default. */
	readonly multiple?: boolean | undefined
	/** Icons alone, each named by its label: an editor's toolbar. */
	readonly iconOnly?: boolean | undefined
	/** No frame around the buttons, for a group inside a toolbar that has one. */
	readonly bare?: boolean | undefined
	readonly orientation?: "horizontal" | "vertical" | undefined
	readonly disabled?: boolean | undefined
	/** names it for tests: `Locator.testId(...)` */
	readonly testID?: string | undefined
}

const styles = themed((t) => ({
	root: {
		flexDirection: "row",
		flexWrap: "wrap",
		alignSelf: "flex-start",
		alignItems: "center",
		gap: t.space.xxs,
		padding: t.space.xxs,
		borderWidth: t.stroke.hairline,
		borderColor: t.color.line,
		borderRadius: t.corner.control,
		backgroundColor: t.color.raised,
	},
	bare: { padding: 0, borderWidth: 0, backgroundColor: "transparent" },
	vertical: { flexDirection: "column", alignItems: "stretch" },
	item: {
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "center",
		gap: t.space.sm,
		minWidth: t.density.control,
		height: t.density.control,
		paddingHorizontal: t.space.md,
		borderRadius: nested(t.corner.control, t.space.xxs),
	},
	iconOnly: { paddingHorizontal: 0 },
	on: { backgroundColor: t.color.selected },
	pressed: { backgroundColor: t.color.hover, transform: [{ scale: t.motion.press }] },
	disabled: { opacity: t.state.disabled },
	label: { ...t.type.control, fontSize: t.font.sm, color: t.color.muted },
	labelOn: { color: t.color.fg },
} as const))

/** The values after pressing `value`: added or removed, and alone unless `multiple`. */
const toggled = (current: ReadonlyArray<string>, value: string, multiple: boolean): ReadonlyArray<string> =>
	current.includes(value) ? current.filter((v) => v !== value) : multiple ? [...current, value] : [value]

export const ToggleGroup = <M>(h: Native.H<M>, options: ToggleGroupOptions<M>) => {
	const s = styles(themeOf(h))
	const group = h.view
		.style({ ...s.root, ...(options.bare === true ? s.bare : {}), ...(options.orientation === "vertical" ? s.vertical : {}) })
		.prop("role", "group")
		.prop("accessibilityLabel", options.label)
		.prop("testID", options.testID)
		.children(
			options.items.map((item) => {
				const on = options.value.includes(item.value)
				const disabled = options.disabled === true || item.disabled === true
				const iconOnly = options.iconOnly === true && item.icon !== undefined
				// a disabled Pressable would replace the state with its own, so a disabled item just has no press
				return Pressable(h, disabled ? {} : { onPress: options.onChange(toggled(options.value, item.value, options.multiple === true)), props: { ...pressFeedback(s.pressed) } })
					.key(item.value)
					.style({ ...s.item, ...(iconOnly ? s.iconOnly : {}), ...(on ? s.on : {}), ...(disabled ? s.disabled : {}) })
					.prop("role", "button")
					.prop("accessibilityState", disabled ? { selected: on, disabled: true } : { selected: on })
					.prop("accessibilityLabel", item.label)
					.children(
						// an icon is a native element, such as Icon(h, "check"); the browser's type is wider
						item.icon as Native.NoTextInput<M>,
						iconOnly ? null : h.text.style({ ...s.label, ...(on ? s.labelOn : {}) }).prop("numberOfLines", 1).children(item.label),
					)
			}),
		)
	return options.key === undefined ? group : group.key(options.key)
}
