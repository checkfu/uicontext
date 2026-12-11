import type { Html } from "effect/ui/html"
import { RadioGroup as KitRadioGroup } from "effect/ui/kit"
import * as stylex from "@stylexjs/stylex"
import type { FieldControlAttrs } from "./FormControls.ts"
import { type Style, sx } from "./Sx.ts"
import { touchArea } from "./touch.stylex.ts"
import { tint } from "./tints.stylex.ts"
import { color, corner, density, font, leading, motion, space, stroke, weight, state } from "./tokens.stylex.ts"

// Radio Group: pick exactly one of a few options that all stay in view (use a Select for a long list,
// a Segmented Control for a compact switch between views). The group is one Tab stop; the arrow keys
// move between options and pick as they go, Space picks, and a name submits the value with its
// form. The caller owns the value: pass `value`, store what `onChange` asks for.
//
//   RadioGroup(h, { id: "plan", label: "Plan", value: model.plan, options: plans,
//     onChange: (value) => Msg.PickedPlan({ value }) })
//
// Inside a FormField (with `group: true`), leave `label` out and pass `field`.

export interface RadioOption {
	readonly value: string
	readonly label: string
	/** a line under the label, read out with the option */
	readonly description?: string | undefined
	readonly disabled?: boolean | undefined
}

const styles = stylex.create({
	group: { display: "flex", flexDirection: "column", gap: space.xs, minInlineSize: 0 },
	horizontal: { flexDirection: "row", flexWrap: "wrap", columnGap: space.xl },
	legend: { marginBlockEnd: space.xs, fontWeight: weight.medium, fontSize: font.sm, color: color.fg },
	// a row of options still has its name on a line of its own
	legendRow: { flexBasis: "100%", marginBlockEnd: 0 },
	option: {
		display: "grid",
		gridTemplateColumns: "16px minmax(0, 1fr)",
		columnGap: space.md,
		rowGap: space.xxs,
		alignItems: "center",
		minBlockSize: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": density.control },
		paddingBlock: space.xxs,
		color: color.fg,
		fontSize: font.base,
		lineHeight: leading.label,
		cursor: "pointer",
		userSelect: "none",
	},
	optionDisabled: { color: color.muted, cursor: "not-allowed" },
	optionReadOnly: { cursor: "default" },
	contents: { display: "contents", cursor: "inherit" },
	description: { gridColumn: "2", color: color.muted, fontSize: font.sm, lineHeight: leading.body },
	radio: {
		boxSizing: "border-box",
		display: "inline-grid",
		placeItems: "center",
		width: 16,
		height: 16,
		margin: 0,
		padding: 0,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: { default: color.controlLine, ":is([data-checked])": color.accent },
		borderRadius: corner.pill,
		backgroundColor: { default: color.panel, ":is([data-checked])": color.accent },
		cursor: { default: "pointer", ":disabled": "not-allowed", ":is([data-readonly])": "default" },
		// a finger gets 44px around the small circle
		position: { default: null, "@media (pointer: coarse)": "relative" },
		"::after": { content: touchArea.content, position: "absolute", insetInline: touchArea.reach, insetBlock: touchArea.reach },
		opacity: { default: 1, ":disabled": state.disabled },
		boxShadow: {
			default: "none",
			":hover:not(:disabled, [data-readonly])": { default: null, "@media (hover: hover) and (pointer: fine)": `0 0 0 3px ${tint.fgWash}` },
		},
		transitionProperty: "background-color, border-color, box-shadow",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
	},
	invalid: { borderColor: { default: color.danger, ":is([data-checked])": color.accent } },
	dot: {
		width: 6,
		height: 6,
		borderRadius: corner.pill,
		backgroundColor: color.accentFg,
		scale: { default: 1, ":is([data-starting-style])": 0.4, ":is([data-ending-style])": 0.4 },
		opacity: { default: 1, ":is([data-starting-style])": 0, ":is([data-ending-style])": 0 },
		transitionProperty: "scale, opacity",
		transitionDuration: motion.base,
		transitionTimingFunction: motion.easeOut,
	},
})

export interface RadioGroupOptions<M> {
	/** the group's id; each option's description is identified from it */
	readonly id: string
	/** names the group among others in the same view; needed for more than one */
	readonly key?: string | undefined
	/** The picked option's value, or null when none is picked yet. The caller keeps it. */
	readonly value: string | null
	/** The choices, each with a value, a label and an optional description. */
	readonly options: ReadonlyArray<RadioOption>
	/** what a pick asks for: the value to store and pass back as `value` */
	readonly onChange: (value: string) => M
	/** a visible name above the options; leave it out inside a FormField */
	readonly label?: string | undefined
	/** the accessible name when there's no visible label */
	readonly ariaLabel?: string | undefined
	/** Stacked or in a row; arrow keys move along either way; `vertical` by default. */
	readonly orientation?: "vertical" | "horizontal" | undefined
	/** No option can be picked or focused. */
	readonly disabled?: boolean | undefined
	/** Shows the pick and stays navigable, but no option can be picked. */
	readonly readOnly?: boolean | undefined
	/** An option must be picked before its form submits. */
	readonly required?: boolean | undefined
	/** the form field: the picked value submits under `name` */
	readonly name?: string | undefined
	/** a FormField's attributes: its label names the group, its description and error describe it */
	readonly field?: FieldControlAttrs | undefined
	/** StyleX styles applied after the group’s own. */
	readonly style?: Style | undefined
}

export const RadioGroup = <M>(h: Html.H<M>, options: RadioGroupOptions<M>) => {
	const labelId = `${options.id}-legend`
	const invalid = options.field?.["aria-invalid"] === "true"
	return KitRadioGroup(h, {
		...(options.key === undefined ? {} : { key: options.key }),
		props: {
			value: options.value,
			items: options.options.map((option) => ({ value: option.value, disabled: option.disabled === true })),
			disabled: options.disabled === true,
			readOnly: options.readOnly === true,
			required: options.required === true,
			invalid,
			...(options.name === undefined ? {} : { name: options.name }),
		},
		onEmit: { Picked: ({ value }) => options.onChange(value) },
		view: (radioGroup) =>
			radioGroup
				.root(h.div)
				.attrs({
					id: options.field?.id ?? options.id,
					"aria-labelledby": options.field?.["aria-labelledby"] ?? (options.label === undefined ? undefined : labelId),
					"aria-describedby": options.field?.["aria-describedby"],
					"aria-label": options.ariaLabel,
					"aria-orientation": options.orientation === "horizontal" ? "horizontal" : undefined,
					...sx(styles.group, options.orientation === "horizontal" && styles.horizontal, options.style),
				})
				.children(
					options.label !== undefined && h.div.attrs({ id: labelId, ...sx(styles.legend, options.orientation === "horizontal" && styles.legendRow) }).children(options.label),
					...options.options.map((option) => {
						const descriptionId = option.description === undefined ? undefined : `${options.id}-${option.value}-description`
						const disabled = options.disabled === true || option.disabled === true
						return h.div
							.key(option.value)
							.attrs(sx(styles.option, disabled && styles.optionDisabled, !disabled && options.readOnly && styles.optionReadOnly))
							.children(
								// the label holds the radio and its text only, so the description isn't read twice
								h.label.attrs(sx(styles.contents)).children(
									radioGroup
										.radio({ element: h.button, value: option.value })
										.attrs({ "aria-describedby": descriptionId, ...sx(styles.radio, invalid && styles.invalid) })
										.children(radioGroup.indicator({ element: h.span, value: option.value })?.attrs(sx(styles.dot))),
									h.span.children(option.label),
								),
								descriptionId !== undefined &&
									h.span.attrs({ id: descriptionId, ...sx(styles.description) }).children(option.description),
							)
					}),
				),
	})
}
