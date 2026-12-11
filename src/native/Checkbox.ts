import { Pressable } from "@effect/ui-native/kit/Pressable"
import type * as Native from "@effect/ui-native/Native"
import { PathIcon } from "./Icon.ts"
import { themed, themeOf, pressFeedback } from "./Theme.ts"
import { a11yState } from "./AccessibilityState.ts"

// Checkbox on a phone: a box with a tick, or a dash while some of what it stands for is ticked,
// beside its label. The whole row takes the press. The caller owns the value: pass `checked`,
// store what `onToggle` asks for.
//
//   Checkbox(h, { label: "Remember me", checked: model.remember, onToggle: (checked) => Msg.ToggledRemember({ checked }) })

export interface CheckboxOptions<M> {
	/** names the checkbox among others in the same view; needed for more than one */
	readonly key?: string | undefined
	/** Whether it's ticked. The caller keeps it and passes back what `onToggle` asks for. */
	readonly checked: boolean
	/** some of what it stands for is ticked: shown as a dash, announced as mixed */
	readonly indeterminate?: boolean | undefined
	/** Can't be pressed, and reads as unavailable. */
	readonly disabled?: boolean | undefined
	/** Shows the value, but a press doesn't change it: a setting only an admin can change. */
	readonly readOnly?: boolean | undefined
	/** Must be ticked: said after its name. */
	readonly required?: boolean | undefined
	/** the visible label beside the box */
	readonly label?: string | undefined
	/** the accessible name when there's no visible label (a row's selection box) */
	readonly ariaLabel?: string | undefined
	/** what a press asks for: the value to store and pass back as `checked` */
	readonly onToggle: (checked: boolean) => M
	/** a line under the label, read after the name: what turning it on does */
	readonly description?: string | undefined
	/** marks the box as wrong, as a group's error does */
	readonly invalid?: boolean | undefined
	/** names it for tests: `Locator.testId(...)` */
	readonly testID?: string | undefined
}

const BOX = 20
const TICK = "M2.25 6.25l2.5 2.5 5-5.5"
const DASH = "M2.5 6h7"

const styles = themed((t) => ({
	row: { flexDirection: "row", alignItems: "center", paddingVertical: t.space.xs, gap: t.space.lg, minHeight: t.density.control },
	alone: { width: t.density.control, height: t.density.control, alignItems: "center", justifyContent: "center" },
	box: {
		width: BOX,
		height: BOX,
		alignItems: "center",
		justifyContent: "center",
		borderWidth: t.stroke.control,
		borderColor: t.color.controlLine,
		borderRadius: t.corner.tag - 1,
		backgroundColor: t.color.panel,
	},
	on: { borderColor: t.color.accent, backgroundColor: t.color.accent },
	invalid: { borderColor: t.color.danger },
	pressed: { opacity: t.state.pressed },
	disabled: { opacity: t.state.disabled },
	text: { flexShrink: 1, gap: t.space.xxs },
	label: { ...t.type.body, fontSize: t.font.lg, color: t.color.fg },
	description: { ...t.type.body, color: t.color.muted },
} as const))

export const Checkbox = <M>(h: Native.H<M>, options: CheckboxOptions<M>) => {
	const theme = themeOf(h)
	const s = styles(theme)
	const mixed = options.indeterminate === true
	const on = options.checked || mixed
	const disabled = options.disabled === true
	const inert = disabled || options.readOnly === true
	const name = options.label ?? options.ariaLabel
	const box = h.view
		.style({ ...s.box, ...(on ? s.on : options.invalid === true ? s.invalid : {}) })
		.children(on && PathIcon(h, mixed ? DASH : TICK, { size: 14, viewBox: 12, strokeWidth: 1.75, color: theme.color.accentFg }))
	// a disabled Pressable would replace the state with its own, so an inert box just has no press
	const row = Pressable(h, inert ? {} : { onPress: options.onToggle(mixed ? true : !options.checked), props: { ...pressFeedback(s.pressed) } })
		.style({ ...(options.label === undefined ? s.alone : s.row), ...(disabled ? s.disabled : {}) })
		.prop("role", "checkbox")
		.prop("accessibilityLabel", name === undefined || options.required !== true ? name : `${name}, required`)
		.prop("accessibilityHint", options.description)
		.prop("accessibilityState", a11yState({ checked: mixed ? "mixed" : options.checked, ...(disabled ? { disabled: true } : {}) }))
		.prop("testID", options.testID)
		.children(
			box,
			// the row says its label and description itself
			options.label !== undefined &&
				h.view
					.style(s.text)
					.prop("importantForAccessibility", "no-hide-descendants")
					.prop("accessibilityElementsHidden", true)
					.children(
						h.text.style(s.label).children(options.label),
						options.description !== undefined && h.text.style(s.description).children(options.description),
					),
		)
	return options.key === undefined ? row : row.key(options.key)
}
