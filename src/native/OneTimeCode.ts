import type * as Native from "@effect/ui-native/Native"
import { Redacted } from "effect"
import { themed, themeOf } from "./Theme.ts"

// OneTimeCode on a phone: the boxes for a verification code. One input lies over them, so typing,
// deleting and a pasted code all work as in any field, and the boxes draw what it holds. The code
// stays `Redacted`, so it never lands in a log.
//
//   OneTimeCode(h, { label: "Verification code", value: model.code,
//     onChange: (code) => Msg.UpdatedCode({ code }), onComplete: (code) => Msg.EnteredCode({ code }) })

export interface OneTimeCodeOptions<M> {
	/** Names the field among others in the same view; needed for more than one. */
	readonly key?: string
	/** What the code is: "Verification code". It names the input. */
	readonly label: string
	/** Hide the label but keep it as the input's name, when a heading above says what to type. */
	readonly hideLabel?: boolean
	/** The code so far. The caller keeps it and stores what `onChange` asks for. */
	readonly value: Redacted.Redacted<string>
	/** How many characters; 6 by default. */
	readonly length?: number
	/** Digits only (`numeric`, the default, with the number pad) or letters and digits. */
	readonly kind?: "numeric" | "alphanumeric"
	/** A gap after every this many boxes, as "123–456"; half the length by default, 0 for none. */
	readonly groupSize?: number
	/** Show dots instead of the characters, for a code read aloud in a shared space. */
	readonly mask?: boolean
	/** A line under the boxes: "We sent it to ada@northwind.example". */
	readonly hint?: string
	/** What's wrong: "That code has expired". Marks every box invalid and is announced. */
	readonly error?: string
	readonly disabled?: boolean
	/** Showing a code that's being checked: the boxes can't change. */
	readonly readOnly?: boolean
	readonly onChange: (value: Redacted.Redacted<string>) => M
	/** Every box is filled: check the code here. Sent in place of `onChange`, so store the code here too. */
	readonly onComplete?: (value: Redacted.Redacted<string>) => M
	/** names it for tests: `Locator.testId(...)` */
	readonly testID?: string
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
	dash: { width: t.space.md, height: t.stroke.control * 2, borderRadius: 1, backgroundColor: t.color.lineStrong },
	// the input lies over the boxes and draws nothing itself
	input: { position: "absolute", top: 0, bottom: 0, start: 0, end: 0, color: "transparent", backgroundColor: "transparent", fontSize: 1 },
	disabled: { opacity: 0.5 },
	hint: { ...t.type.meta, fontWeight: t.weight.regular, color: t.color.muted },
	error: { ...t.type.meta, color: t.color.danger },
} as const))

/** What typing leaves in the boxes: only the kind's characters, no more than fit. */
const cleaned = (text: string, kind: "numeric" | "alphanumeric", length: number) =>
	(kind === "numeric" ? text.replace(/\D/gu, "") : text.replace(/[^\da-z]/giu, "").toUpperCase()).slice(0, length)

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
			h.input
				.style(s.input)
				.value(code)
				.prop("editable", !locked)
				.prop("maxLength", length)
				.prop("keyboardType", kind === "numeric" ? "numeric" : "default")
				.prop("autoCapitalize", "characters")
				.prop("autoCorrect", false)
				.prop("selectionColor", "transparent")
				.prop("secureTextEntry", options.mask === true)
				.prop("accessibilityLabel", options.label)
				.prop("accessibilityHint", message)
				.prop("accessibilityState", { disabled: options.disabled === true })
				.prop("testID", options.testID)
				.on("input", ({ value }) => {
					const next = cleaned(value, kind, length)
					const redacted = Redacted.make(next)
					return next.length === length && options.onComplete !== undefined ? options.onComplete(redacted) : options.onChange(redacted)
				}),
		),
		message !== undefined &&
			h.text.style(invalid ? s.error : s.hint).prop("importantForAccessibility", invalid ? "auto" : "no").prop("accessibilityLiveRegion", invalid ? "polite" : "none").children(message),
	)
	return options.key === undefined ? field : field.key(options.key)
}
