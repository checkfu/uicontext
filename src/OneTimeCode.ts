import type { Html } from "effect/ui/html"
import { OTPField } from "effect/ui/kit"
import * as stylex from "@stylexjs/stylex"
import { Redacted } from "effect"
import { type Style, sx } from "./Sx.ts"
import { color, corner, font, motion, space, stroke, weight, family } from "./tokens.stylex.ts"
import { only } from "./Emit.ts"

// OneTimeCode: the boxes for a verification code from an email, a text or an authenticator app. Typing
// moves to the next box, Backspace goes back across them, and a pasted or autofilled code fills them
// all at once (`autocomplete="one-time-code"`, so a phone offers the code from its messages). The
// kit's `OTPField` owns the keys and focus; the code stays `Redacted`, so it never lands in a log.
//
//   OneTimeCode(h, { label: "Verification code", value: model.code,
//     onChange: (code) => Msg.UpdatedCode({ code }), onComplete: (code) => Msg.EnteredCode({ code }) })

const settle = stylex.keyframes({ from: { transform: `scale(${motion.pop})` }, to: { transform: "none" } })

const styles = stylex.create({
	root: { display: "grid", gap: space.sm, justifyItems: "start", minInlineSize: 0 },
	label: { fontSize: font.sm, fontWeight: weight.medium, color: color.fg },
	// tighter on a touch screen, so six boxes keep 44px each on a phone
	slots: { display: "flex", alignItems: "center", inlineSize: "100%", gap: { default: space.sm, "@container (max-width: 300px)": space.xs, "@media (pointer: coarse)": space.xs } },
	wrap: { containerType: "inline-size", inlineSize: "100%" },
	slot: {
		boxSizing: "border-box",
		// boxes share the row and shrink before they overflow it: eight fit at 320px
		flexGrow: 1,
		flexShrink: 1,
		flexBasis: 0,
		minInlineSize: 26,
		maxInlineSize: 44,
		blockSize: { default: 52, "@container (max-width: 340px)": 46 },
		padding: 0,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: {
			default: color.controlLine,
			":focus-visible": color.focusRing,
			":is([aria-invalid=true])": color.danger,
			":is(:disabled, [readonly])": color.lineStrong,
		},
		borderRadius: corner.control,
		backgroundColor: { default: color.panel, ":is(:disabled, [readonly])": color.raised },
		color: { default: color.fg, ":disabled": color.muted },
		fontFamily: family.mono,
		fontSize: 22,
		fontWeight: weight.medium,
		fontVariantNumeric: "tabular-nums",
		textAlign: "center",
		caretColor: color.fg,
		outline: {
			default: "none",
			":focus-visible": `${stroke.focus} solid ${color.focusRing}`,
			":is([aria-invalid=true]):focus-visible": `${stroke.focus} solid ${color.danger}`,
		},
		outlineOffset: 0,
		transitionProperty: "border-color",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
	},
	// a filled box settles in, so each digit lands visibly; reduced motion keeps it still
	filled: { animationName: { default: settle, "@media (prefers-reduced-motion: reduce)": "none" }, animationDuration: motion.fast, animationTimingFunction: motion.easeOut },
	dash: { inlineSize: 10, blockSize: 2, borderRadius: corner.pill, backgroundColor: color.lineStrong, flexShrink: 0 },
	hint: { margin: 0, fontSize: font.sm, color: color.muted },
	error: { margin: 0, fontSize: font.sm, color: color.danger },
})

export interface OneTimeCodeOptions<M> {
	/** Names the field among others in the same view; needed for more than one. */
	readonly key?: string | undefined
	/** What the code is: "Verification code". It names the boxes, "Verification code 2 of 6". */
	readonly label: string
	/** Hide the label but keep it as the boxes' name, when a heading above says what to type. */
	readonly hideLabel?: boolean | undefined
	/** The code so far. The caller keeps it and stores what `onChange` asks for. */
	readonly value: Redacted.Redacted<string>
	/** How many characters; 6 by default. */
	readonly length?: number | undefined
	/** Digits only (`numeric`, the default, with the number keypad on a phone) or letters and digits. */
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
	/** The form field the whole code submits under. */
	readonly name?: string | undefined
	readonly onChange: (value: Redacted.Redacted<string>) => M
	/** Every box is filled: check the code here. */
	readonly onComplete?: ((value: Redacted.Redacted<string>) => M) | undefined
	/** StyleX styles applied after the field's own. */
	readonly style?: Style | undefined
}

export const OneTimeCode = <M>(h: Html.H<M>, options: OneTimeCodeOptions<M>) => {
	const length = options.length ?? 6
	const group = options.groupSize ?? (length % 2 === 0 && length > 4 ? length / 2 : 0)
	const labelId = h.id("otp-label", options.key ?? "")
	const messageId = h.id("otp-message", options.key ?? "")
	const filled = Redacted.value(options.value).length
	const invalid = options.error !== undefined
	const message = options.error ?? options.hint
	return h.div.attrs(sx(styles.root, options.style)).children(
		h.span.attrs({ id: labelId, ...sx(options.hideLabel === true ? null : styles.label) }).attrs(options.hideLabel === true ? { hidden: "" } : {}).children(options.label),
		h.div.attrs(sx(styles.wrap)).children(
			OTPField(h, {
				...(options.key === undefined ? {} : { key: options.key }),
				props: {
					value: options.value,
					length,
					validationType: options.kind ?? "numeric",
					inputMode: options.kind === "alphanumeric" ? "text" : "numeric",
					autoComplete: "one-time-code",
					mask: options.mask === true,
					disabled: options.disabled === true,
					readOnly: options.readOnly === true,
					...(options.name === undefined ? {} : { name: options.name }),
				},
				onEmit: only({
					Updated: ({ value }) => options.onChange(value),
					Completed: ({ value }) => (options.onComplete === undefined ? undefined : options.onComplete(value)),
				}),
				view: (otpField) =>
					otpField.root(h.div).attrs({
						"aria-labelledby": labelId,
						"aria-describedby": message === undefined ? undefined : messageId,
						// a press on any box lands on the first empty one, so a long code's narrow boxes still work
						"data-small-target": length > 6 ? "more boxes than fit 44px each; a press goes to the first empty box" : undefined,
						...sx(styles.slots),
					}).children(
						Array.from({ length }, (_, index) => [
							group > 0 && index > 0 && index % group === 0 ? h.span.key(`dash-${index}`).attrs({ "aria-hidden": "true", ...sx(styles.dash) }) : null,
							otpField.input({
								index,
								element: h.input.key(String(index)).attrs({ "aria-invalid": invalid ? "true" : undefined, ...sx(styles.slot, index < filled && styles.filled) }),
							}),
						]).flat(),
					),
			}),
		),
		message === undefined
			? null
			: h.p.attrs({ id: messageId, role: invalid ? "alert" : undefined, ...sx(invalid ? styles.error : styles.hint) }).children(message),
	)
}
