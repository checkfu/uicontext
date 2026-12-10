import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { labels } from "../locale/labels.ts"
import { pickerLabels } from "../locale/en/picker.ts"
import { ComboboxLogic, ComboboxMessage, matching } from "../Picker.core.ts"
import { GlyphView } from "./Glyph.ts"
import type { Glyph } from "../domain/Glyph.ts"
import { Icon } from "./Icon.ts"
import { Sheet } from "./Sheet.ts"
import { themed, themeOf, pressFeedback } from "./Theme.ts"
import { a11yState } from "./AccessibilityState.ts"

export { ComboboxEvents, ComboboxOption, ComboboxProps, PickerEvents, PickerOption, PickerProps } from "../Picker.core.ts"

const { t } = labels(pickerLabels)

// Combobox on a phone: a button showing the current value that opens the choices in a sheet from the
// bottom, with a field on top to filter them by typing. A pick asks the caller to change the value
// and closes the sheet. It takes the browser's props and emits the same `RequestedChange`:
//
//   Combobox(h, { props: { name: "Status", options, selected: issue.status, empty }, onEmit: { RequestedChange: ({ value }) => ... } })

const styles = themed((t) => ({
	trigger: {
		flexDirection: "row",
		alignItems: "center",
		gap: t.space.md,
		minHeight: t.density.control,
		paddingHorizontal: t.space.md,
		borderRadius: t.corner.control,
		borderCurve: "continuous",
	},
	iconOnly: { width: t.density.control, paddingHorizontal: 0, justifyContent: "center" },
	pressed: { backgroundColor: t.color.hover },
	disabled: { opacity: t.state.disabled },
	value: { ...t.type.control, fontSize: t.font.base, color: t.color.fg, flexShrink: 1 },
	input: {
		...t.type.body,
		fontSize: t.font.lg,
		lineHeight: undefined,
		color: t.color.fg,
		backgroundColor: t.color.panel,
		minHeight: t.density.control,
		paddingHorizontal: t.space.lg,
		borderWidth: t.stroke.control,
		borderColor: t.color.controlLine,
		borderRadius: t.corner.control,
	},
	rows: { marginHorizontal: -t.space.md },
	row: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.row, paddingHorizontal: t.space.md, borderRadius: t.corner.control, borderCurve: "continuous" },
	label: { ...t.type.control, fontSize: t.font.lg, color: t.color.fg, flex: 1, minWidth: 0 },
	empty: { ...t.type.body, color: t.color.faint, paddingVertical: t.space.lg, textAlign: "center" },
} as const))

/** Whether a glyph draws anything: an empty text glyph leaves the label at the start. */
const drawn = (glyph: Glyph) => glyph._tag !== "Text" || glyph.text !== "" || glyph.icon !== undefined

export const Combobox = Native.component(ComboboxLogic).make({
	view: (h, model) => {
		const props = h.props
		const theme = themeOf(h)
		const s = styles(theme)
		const name = props.name
		const selected = props.selected
		const options = props.options
		const iconOnly = (props.iconOnly ?? props.compact) === true
		const disabled = props.disabled === true
		const readOnly = props.readOnly === true
		const current = options.find((o) => o.value === selected) ?? props.empty
		const shown = matching(options, model.query)
		const lower = name.toLowerCase()
		return h.view.children(
			Pressable(h, { ...(disabled ? {} : { onPress: ComboboxMessage.RequestedOpen() }), props: { disabled, ...pressFeedback(s.pressed), hitSlop: 4 } })
				.style({ ...s.trigger, ...(iconOnly ? s.iconOnly : {}), ...(model.open ? s.pressed : {}), ...(disabled ? s.disabled : {}) })
				.prop("role", "button")
				.prop("accessibilityLabel", `${name}: ${current.label}`)
				.prop("accessibilityHint", readOnly ? t(h, "picker.nameReadOnly", { name }) : undefined)
				.children(
					drawn(current.glyph) && h.view.prop("importantForAccessibility", "no-hide-descendants").children(GlyphView(h, current.glyph)),
					!iconOnly && h.text.style(s.value).prop("numberOfLines", 1).prop("importantForAccessibility", "no").children(current.label),
				),
			Sheet(h, {
				key: "picker",
				open: model.open,
				title: name,
				onOpenChange: (open) => (open ? undefined : ComboboxMessage.RequestedClose()),
				children: [
					h.input
						.style(s.input)
						.value(model.query)
						.placeholder(readOnly ? t(h, "picker.findAName", { name: lower }) : t(h, "picker.changeName", { name: lower }))
						.prop("placeholderTextColor", theme.color.faint)
						.prop("selectionColor", theme.color.accent)
						.prop("autoCapitalize", "none")
						.prop("autoCorrect", false)
						.prop("returnKeyType", "search")
						.prop("accessibilityLabel", t(h, "picker.filterName", { name: lower }))
						.on("input", ({ value }) => ComboboxMessage.RequestedQuery({ query: value })),
					shown.length === 0
						? h.text.style(s.empty).prop("accessibilityLiveRegion", "polite").children(t(h, "picker.noNameMatchesQuery", { name: lower, query: model.query.trim() }))
						: h.view.style(s.rows).prop("role", "radiogroup").prop("accessibilityLabel", name).children(
								shown.map((o) => {
									const checked = o.value === selected
									return Pressable(h, { ...(readOnly ? {} : { onPress: ComboboxMessage.PickedOption({ value: o.value }) }), props: { disabled: readOnly, ...pressFeedback(s.pressed) } })
										.key(o.value)
										.style(s.row)
										.prop("role", "radio")
										.prop("accessibilityLabel", o.label)
										.prop("accessibilityState", a11yState({ checked, disabled: readOnly }))
										.children(
											drawn(o.glyph) && h.view.prop("importantForAccessibility", "no-hide-descendants").children(GlyphView(h, o.glyph)),
											h.text.style(s.label).prop("numberOfLines", 1).children(o.label),
											checked && Icon(h, "check", { size: 18, color: theme.color.accent }),
										)
								}),
							),
				],
			}),
		)
	},
})

/** @deprecated Use `Combobox`. */
export const Picker = Combobox
