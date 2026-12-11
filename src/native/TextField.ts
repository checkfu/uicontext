import type * as Native from "@effect/ui-native/Native"
import { labels } from "../locale/labels.ts"
import { formControlsLabels } from "../locale/en/formControls.ts"
import { themed, themeOf } from "./Theme.ts"
import { a11yState } from "./AccessibilityState.ts"

const { t } = labels(formControlsLabels)

// A text field on a phone: a label, the input, and a hint or an error under it, read together. The
// browser builds the same thing from FormField and Input; a phone has no `<label for>`, so the label
// and the lines under it become the input's accessible name and hint.
//
//   TextField(h, { label: "Email", value: model.email, keyboard: "email-address",
//     onChange: (value) => Msg.ChangedEmail({ value }), error: model.emailError })

export interface TextFieldOptions<M> {
	/** names the field among others in the same view */
	readonly key?: string | undefined
	/** The label's text, which names the input. */
	readonly label: string
	/** Reads the label out but doesn't show it: the field sits under a heading that already says it. */
	readonly hideLabel?: boolean | undefined
	/** The value; the caller keeps it and stores what `onChange` reports. */
	readonly value: string
	/** what typing reports */
	readonly onChange: (value: string) => M
	/** what the return key sends */
	readonly onSubmit?: M | undefined
	/** What the empty field shows. */
	readonly placeholder?: string | undefined
	/** A hint under the input, read out with it. */
	readonly description?: string | undefined
	/** What's wrong with the value: shown under the input, announced, and marks it invalid. */
	readonly error?: string | undefined
	/** A short note at the end of the label's line: a count such as "12/48". */
	readonly hint?: string | undefined
	/** The hint warns, as a count past its limit does. */
	readonly hintOver?: boolean | undefined
	/** An empty value is an error: a mark after the label. */
	readonly required?: boolean | undefined
	/** May stay empty, said after the label. */
	readonly optional?: boolean | undefined
	/** Can't be edited, and reads as unavailable. */
	readonly disabled?: boolean | undefined
	/** `sm` for dense rows; `md` by default. */
	readonly size?: "sm" | "md" | undefined
	/** Several lines that grow with the text. */
	readonly multiline?: boolean | undefined
	/** Hides what's typed: a password. */
	readonly secure?: boolean | undefined
	/** The keyboard the phone shows. */
	readonly keyboard?: "default" | "email-address" | "numeric" | "phone-pad" | "url" | "decimal-pad" | undefined
	/** Capitalizes as you type; `sentences` by default, `none` for emails and handles. */
	readonly autoCapitalize?: "none" | "sentences" | "words" | "characters" | undefined
	/** What the return key says. */
	readonly returnKey?: "done" | "go" | "next" | "search" | "send" | undefined
	/** takes the keyboard when it appears: the first field of a sheet that's for typing */
	readonly autoFocus?: boolean | undefined
	/** names it for tests: `Locator.testId(...)` */
	readonly testID?: string | undefined
}

const styles = themed((t) => ({
	field: { gap: t.space.xs },
	labelRow: { flexDirection: "row", alignItems: "baseline", gap: t.space.sm },
	label: { ...t.type.control, color: t.color.fg, flexShrink: 1 },
	mark: { color: t.color.danger },
	optional: { ...t.type.control, fontWeight: t.weight.regular, color: t.color.muted },
	hint: { ...t.type.meta, color: t.color.muted, marginStart: "auto" },
	hintOver: { color: t.color.warning },
	input: {
		...t.type.body,
		fontSize: t.font.lg,
		lineHeight: undefined,
		color: t.color.fg,
		backgroundColor: t.color.panel,
		minHeight: t.density.control,
		paddingHorizontal: t.space.lg,
		paddingVertical: t.space.sm,
		borderWidth: t.stroke.control,
		borderColor: t.color.controlLine,
		borderRadius: t.corner.control,
	},
	small: { fontSize: t.font.base, paddingHorizontal: t.space.md },
	multiline: { minHeight: t.density.control * 2, paddingVertical: t.space.md, textAlignVertical: "top" },
	invalid: { borderColor: t.color.danger },
	disabled: { opacity: t.state.disabled },
	description: { ...t.type.meta, fontWeight: t.weight.regular, color: t.color.muted },
	error: { ...t.type.meta, color: t.color.danger },
} as const))

export const TextField = <M>(h: Native.H<M>, options: TextFieldOptions<M>) => {
	const theme = themeOf(h)
	const s = styles(theme)
	const invalid = options.error !== undefined && options.error !== ""
	const hint = [options.description, invalid ? options.error : undefined].filter((line) => line !== undefined && line !== "").join(". ")
	// iOS keeps typed text in the color it was typed in: a new field per scheme repaints it
	let input = h.input
		.key(`field-${theme.scheme}`)
		.style({
			...s.input,
			...(options.size === "sm" ? s.small : {}),
			...(options.multiline === true ? s.multiline : {}),
			...(invalid ? s.invalid : {}),
		})
		.value(options.value)
		.placeholder(options.placeholder)
		.prop("placeholderTextColor", theme.color.faint)
		.prop("selectionColor", theme.color.accent)
		.prop("editable", options.disabled !== true)
		.prop("multiline", options.multiline === true)
		.prop("secureTextEntry", options.secure === true)
		.prop("keyboardType", options.keyboard ?? "default")
		.prop("autoCapitalize", options.autoCapitalize ?? "sentences")
		.prop("returnKeyType", options.returnKey)
		.prop("autoFocus", options.autoFocus === true)
		.prop("accessibilityLabel", options.required === true ? `${options.label}, required` : options.label)
		.prop("accessibilityHint", hint === "" ? undefined : hint)
		.prop("accessibilityState", a11yState({ disabled: options.disabled === true }))
		.prop("testID", options.testID)
		.on("input", ({ value }) => options.onChange(value))
	if (options.onSubmit !== undefined) input = input.on("submit", options.onSubmit)
	const field = h.view.style({ ...s.field, ...(options.disabled === true ? s.disabled : {}) }).children(
		options.hideLabel !== true && h.view.style(s.labelRow).children(
			h.text.style(s.label).prop("importantForAccessibility", "no").children(
				options.label,
				options.required === true && h.text.style(s.mark).children(" *"),
			),
			options.optional === true && h.text.style(s.optional).children(t(h, "formControls.optional")),
			options.hint !== undefined && h.text.style({ ...s.hint, ...(options.hintOver === true ? s.hintOver : {}) }).children(options.hint),
		),
		input,
		options.description !== undefined && h.text.style(s.description).children(options.description),
		invalid && h.text.style(s.error).prop("accessibilityLiveRegion", "polite").children(options.error),
	)
	return options.key === undefined ? field : field.key(options.key)
}
