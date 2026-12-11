import * as Native from "@effect/ui-native/Native"
import { UiSchema } from "effect/ui"
import { Redacted, Schema } from "effect"
import { themed, themeOf, themeSource } from "./Theme.ts"
import { a11yState } from "./AccessibilityState.ts"

// OneTimeCode on a phone: the boxes for a verification code. One input lies over them, so typing,
// deleting and a pasted code all work as in any field, and the boxes draw what it holds. The code
// stays `Redacted`, so it never lands in a log.
//
//   OneTimeCode(h, { label: "Verification code", value: model.code,
//     onChange: (code) => Msg.UpdatedCode({ code }), onComplete: (code) => Msg.EnteredCode({ code }) })

export interface OneTimeCodeOptions<M> {
	/** Names the field among others in the same view; needed for more than one. */
	readonly key?: string | undefined
	/** What the code is: "Verification code". It names the input. */
	readonly label: string
	/** Hide the label but keep it as the input's name, when a heading above says what to type. */
	readonly hideLabel?: boolean | undefined
	/** The code so far. The caller keeps it and stores what `onChange` asks for. */
	readonly value: Redacted.Redacted<string>
	/** How many characters; 6 by default. */
	readonly length?: number | undefined
	/** Digits only (`numeric`, the default, with the number pad) or letters and digits. */
	readonly kind?: "numeric" | "alphanumeric" | undefined
	/** A gap after every this many boxes, as "123–456"; half the length by default, 0 for none. */
	readonly groupSize?: number | undefined
	/** Show dots instead of the characters, for a code read aloud in a shared space. */
	readonly mask?: boolean | undefined
	/** A line under the boxes: "We sent it to ada@northwind.example". */
	readonly hint?: string | undefined
	/** What's wrong: "That code has expired". Marks every box invalid and is announced. */
	readonly error?: string | undefined
	readonly disabled?: boolean | undefined
	/** Showing a code that's being checked: the boxes can't change. */
	readonly readOnly?: boolean | undefined
	/** Each edit, the last box's included. Store it and pass it back as `value`. */
	readonly onChange: (value: Redacted.Redacted<string>) => M
	/** Every box is filled: check the code here. Sent right after `onChange`. */
	readonly onComplete?: ((value: Redacted.Redacted<string>) => M) | undefined
	/** names it for tests: `Locator.testId(...)` */
	readonly testID?: string | undefined
}

const styles = themed((t) => ({
	root: { gap: t.space.sm },
	label: { ...t.type.control, color: t.color.fg },
	wrap: { alignSelf: "flex-start", maxWidth: "100%" },
	slots: { flexDirection: "row", alignItems: "center", gap: t.space.sm },
	slot: {
		width: t.density.control,
		height: t.density.control + t.space.md,
		flexShrink: 1,
		alignItems: "center",
		justifyContent: "center",
		borderWidth: t.stroke.control,
		borderColor: t.color.controlLine,
		borderRadius: t.corner.control,
		backgroundColor: t.color.panel,
	},
	next: { borderColor: t.color.accent, borderWidth: 2 },
	invalid: { borderColor: t.color.danger },
	char: { ...t.type.section, fontSize: t.font.xl, color: t.color.fg, fontVariant: ["tabular-nums"] },
	dash: { width: t.space.md, height: t.stroke.control * 2, borderRadius: t.corner.pill, backgroundColor: t.color.lineStrong },
	// the input lies over the boxes and draws nothing itself
	input: { position: "absolute", top: 0, bottom: 0, start: 0, end: 0, color: "transparent", backgroundColor: "transparent", fontSize: 1 },
	disabled: { opacity: t.state.disabled },
	hint: { ...t.type.meta, fontWeight: t.weight.regular, color: t.color.muted },
	error: { ...t.type.meta, color: t.color.danger },
} as const))

/** What typing leaves in the boxes: only the kind's characters, no more than fit. */
const cleaned = (text: string, kind: "numeric" | "alphanumeric", length: number) =>
	(kind === "numeric" ? text.replace(/\D/gu, "") : text.replace(/[^\da-z]/giu, "").toUpperCase()).slice(0, length)

const Code = Schema.Redacted(Schema.String)

const CodeInputMessage = UiSchema.TaggedEnum({ Typed: { value: Code } })
const CodeInputEvents = UiSchema.TaggedEnum({ Changed: { value: Code }, Completed: { value: Code } })

/** The input over the boxes: it sends each edit, and a full code once more as complete. */
const CodeInput = Native.component({
	name: "OneTimeCodeInput",
	props: Schema.Struct({
		label: Schema.String,
		code: Code,
		length: Schema.Number,
		kind: Schema.Literals(["numeric", "alphanumeric"]),
		locked: Schema.Boolean,
		mask: Schema.Boolean,
		disabled: Schema.Boolean,
		hint: Schema.optional(Schema.String),
		testID: Schema.optional(Schema.String),
	}),
	model: Schema.Struct({}),
	message: CodeInputMessage,
	events: CodeInputEvents,
	reads: { theme: themeSource },
}).make({
	init: () => ({}),
	update: {
		Typed: ($, { value }) => {
			const next = cleaned(Redacted.value(value), $.props.kind, $.props.length)
			const code = Redacted.make(next)
			const changed = $.emit(CodeInputEvents.Changed({ value: code }))
			return next.length === $.props.length ? changed.emit(CodeInputEvents.Completed({ value: code })) : changed
		},
	},
	view: (h) => {
		const p = h.props
		return h.input
			.style(styles(themeOf(h)).input)
			.value(Redacted.value(p.code))
			.prop("editable", !p.locked)
			.prop("maxLength", p.length)
			.prop("keyboardType", p.kind === "numeric" ? "numeric" : "default")
			.prop("autoCapitalize", "characters")
			.prop("autoCorrect", false)
			.prop("selectionColor", "transparent")
			.prop("secureTextEntry", p.mask)
			.prop("accessibilityLabel", p.label)
			.prop("accessibilityHint", p.hint)
			.prop("accessibilityState", a11yState({ disabled: p.disabled }))
			.prop("testID", p.testID)
			.on("input", ({ value }) => CodeInputMessage.Typed({ value: Redacted.make(value) }))
	},
})

export const OneTimeCode = <M>(h: Native.H<M>, options: OneTimeCodeOptions<M>) => {
	const s = styles(themeOf(h))
	const length = options.length ?? 6
	const kind = options.kind ?? "numeric"
	const group = options.groupSize ?? (length % 2 === 0 && length > 4 ? length / 2 : 0)
	const code = Redacted.value(options.value)
	const invalid = options.error !== undefined
	const locked = options.disabled === true || options.readOnly === true
	const message = options.error ?? options.hint
	const field = h.view.style({ ...s.root, ...(options.disabled === true ? s.disabled : {}) }).children(
		options.hideLabel !== true && h.text.style(s.label).prop("importantForAccessibility", "no").children(options.label),
		h.view.style(s.wrap).children(
			h.view
				.style(s.slots)
				.prop("importantForAccessibility", "no-hide-descendants")
				.prop("accessibilityElementsHidden", true)
				.children(
					Array.from({ length }, (_, index) => [
						group > 0 && index > 0 && index % group === 0 ? h.view.key(`dash-${index}`).style(s.dash) : null,
						h.view
							.key(String(index))
							.style({ ...s.slot, ...(invalid ? s.invalid : !locked && index === code.length ? s.next : {}) })
							.children(index < code.length && h.text.style(s.char).children(options.mask === true ? "•" : code[index]!)),
					]).flat(),
				),
			CodeInput(h, {
				...(options.key === undefined ? {} : { key: options.key }),
				props: {
					label: options.label,
					code: options.value,
					length,
					kind,
					locked,
					mask: options.mask === true,
					disabled: options.disabled === true,
					...(message === undefined ? {} : { hint: message }),
					...(options.testID === undefined ? {} : { testID: options.testID }),
				},
				onEmit: {
					Changed: ({ value }) => options.onChange(value),
					Completed: ({ value }) => (options.onComplete === undefined ? undefined : options.onComplete(value)),
				},
			}),
		),
		message !== undefined &&
			h.text.style(invalid ? s.error : s.hint).prop("importantForAccessibility", invalid ? "auto" : "no").prop("accessibilityLiveRegion", invalid ? "polite" : "none").children(message),
	)
	return options.key === undefined ? field : field.key(options.key)
}
