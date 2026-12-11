import { Pressable } from "@effect/ui-native/kit/Pressable"
import type * as Native from "@effect/ui-native/Native"
import { themed, themeOf, pressFeedback } from "./Theme.ts"

// RadioGroup on a phone: one choice among a few, each a full-width row with a round mark. A press
// anywhere on the row picks it; the caller keeps `value`. A description is read after its label.
//
//   RadioGroup(h, { label: "Plan", value: model.plan,
//     options: [{ value: "free", label: "Free" }, { value: "pro", label: "Pro", description: "$8 a month" }],
//     onChange: (plan) => Msg.ChangedPlan({ plan }) })

export interface RadioOption {
	readonly value: string
	readonly label: string
	/** a line under the label, read out with the option */
	readonly description?: string | undefined
	readonly disabled?: boolean | undefined
}

export interface RadioGroupOptions<M> {
	/** names the group among others in the same view; needed for more than one */
	readonly key?: string | undefined
	/** The picked option's value, or null when none is picked yet. The caller keeps it. */
	readonly value: string | null
	/** The choices, each with a value, a label and an optional description. */
	readonly options: ReadonlyArray<RadioOption>
	/** what a pick asks for: the value to store and pass back as `value` */
	readonly onChange: (value: string) => M
	/** a visible name above the options */
	readonly label?: string | undefined
	/** the accessible name when there's no visible label */
	readonly ariaLabel?: string | undefined
	/** Stacked or in a row; `vertical` by default. */
	readonly orientation?: "vertical" | "horizontal" | undefined
	/** No option can be picked. */
	readonly disabled?: boolean | undefined
	/** Shows the pick, but no option can be picked. */
	readonly readOnly?: boolean | undefined
	/** An option must be picked: said after the group's name. */
	readonly required?: boolean | undefined
	/** names it for tests: `Locator.testId(...)` */
	readonly testID?: string | undefined
}

const MARK = 20

const styles = themed((t) => ({
	group: { gap: t.space.xxs, minWidth: 0 },
	horizontal: { flexDirection: "row", flexWrap: "wrap", columnGap: t.space.xl },
	legend: { ...t.type.control, color: t.color.fg, marginBottom: t.space.xs },
	legendRow: { width: "100%", marginBottom: 0 },
	option: { flexDirection: "row", alignItems: "center", gap: t.space.lg, minHeight: t.density.control, paddingVertical: t.space.xs },
	pressed: { opacity: t.state.pressed },
	disabled: { opacity: t.state.disabled },
	mark: {
		width: MARK,
		height: MARK,
		alignItems: "center",
		justifyContent: "center",
		borderWidth: t.stroke.control,
		borderColor: t.color.controlLine,
		borderRadius: t.corner.pill,
		backgroundColor: t.color.panel,
	},
	markOn: { borderColor: t.color.accent, backgroundColor: t.color.accent },
	dot: { width: 8, height: 8, borderRadius: t.corner.pill, backgroundColor: t.color.accentFg },
	text: { flexShrink: 1, gap: t.space.xxs },
	label: { ...t.type.body, fontSize: t.font.lg, color: t.color.fg },
	description: { ...t.type.body, color: t.color.muted },
} as const))

export const RadioGroup = <M>(h: Native.H<M>, options: RadioGroupOptions<M>) => {
	const s = styles(themeOf(h))
	const horizontal = options.orientation === "horizontal"
	const name = options.label ?? options.ariaLabel
	const group = h.view
		.style({ ...s.group, ...(horizontal ? s.horizontal : {}) })
		.prop("role", "radiogroup")
		.prop("accessibilityLabel", name === undefined || options.required !== true ? name : `${name}, required`)
		.prop("testID", options.testID)
		.children(
			options.label !== undefined &&
				h.text.style({ ...s.legend, ...(horizontal ? s.legendRow : {}) }).prop("importantForAccessibility", "no").children(options.label),
			options.options.map((option) => {
				const picked = option.value === options.value
				const disabled = options.disabled === true || option.disabled === true
				const inert = disabled || options.readOnly === true || picked
				// a disabled Pressable would replace the state with its own, so an inert one just has no press
				return Pressable(h, inert ? {} : { onPress: options.onChange(option.value), props: { ...pressFeedback(s.pressed) } })
					.key(option.value)
					.style({ ...s.option, ...(disabled ? s.disabled : {}) })
					.prop("role", "radio")
					.prop("accessibilityState", disabled ? { checked: picked, disabled: true } : { checked: picked })
					.prop("accessibilityLabel", option.label)
					.prop("accessibilityHint", option.description)
					.children(
						h.view.style({ ...s.mark, ...(picked ? s.markOn : {}) }).children(picked && h.view.style(s.dot)),
						// the row says its label and description itself
						h.view
							.style(s.text)
							.prop("importantForAccessibility", "no-hide-descendants")
							.prop("accessibilityElementsHidden", true)
							.children(
								h.text.style(s.label).children(option.label),
								option.description !== undefined && h.text.style(s.description).children(option.description),
							),
					)
			}),
		)
	return options.key === undefined ? group : group.key(options.key)
}
