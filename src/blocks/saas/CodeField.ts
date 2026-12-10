import { blinking } from "../../Loop.ts"
import { type Renderer, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { sx } from "../../Sx.ts"
import { color, corner, motion, space, stroke, weight, family, font } from "../../tokens.stylex.ts"
import { localeSource } from "../../Locale.ts"

// A one-time code: one real input drawn as a row of boxes. Because it's one input, paste, the
// phone's "from Messages" suggestion (`autocomplete="one-time-code"`), Backspace and selection all
// work as they do in any field; the boxes only show what's typed and where the next digit goes.
// Anything that isn't a digit is dropped, so a code pasted as "123 456" or "123-456" still fits.

export const CodeFieldProps = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	value: Schema.String,
	/** digits in the code; 6 by default */
	length: Schema.optional(Schema.Number),
	/** the field's accessible name */
	label: Schema.String,
	invalid: Schema.optional(Schema.Boolean),
	disabled: Schema.optional(Schema.Boolean),
	describedBy: Schema.optional(Schema.String),
})
export type CodeFieldProps = typeof CodeFieldProps.Type

const CodeFieldMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	UpdatedInput: { value: Schema.String },
	FocusedInput: {},
	BlurredInput: {},
})

export const CodeFieldEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** the digits typed so far */
	RequestedChange: { value: Schema.String },
	/** every digit is in: the app may check the code at once */
	RequestedFill: { value: Schema.String },
})

/** The digits in what was typed or pasted, at most `length`. */
export const codeDigits = (text: string, length = 6) => text.replaceAll(/\D/gu, "").slice(0, length)

/** The input inside a code field, to move focus to it. */
export const CodeInputRef: Renderer.Ref<HTMLInputElement> = /* @__PURE__ */ Html.ref("CodeField.input", "input")

const styles = stylex.create({
	root: { position: "relative", display: "flex", justifyContent: "center", gap: space.sm },
	group: { display: "grid", gridAutoFlow: "column", gridAutoColumns: "minmax(0, 48px)", gap: space.sm, minWidth: 0, flexGrow: 1, justifyContent: "center" },
	dash: { alignSelf: "center", width: 8, height: 2, flexShrink: 0, borderRadius: `calc(${corner.tag} - 5px)`, backgroundColor: color.lineStrong },
	cell: {
		boxSizing: "border-box",
		display: "grid",
		placeItems: "center",
		height: { default: 52, "@container (max-width: 340px)": 46 },
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.controlLine,
		borderRadius: corner.control,
		backgroundColor: color.panel,
		fontFamily: family.mono,
		fontSize: 22,
		fontWeight: weight.medium,
		fontVariantNumeric: "tabular-nums",
		color: color.fg,
		transitionProperty: "border-color",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
	},
	// the box the next digit goes in, while the field has focus: the shared ring on its border
	active: {
		borderColor: color.focusRing,
		outline: `${stroke.focus} solid ${color.focusRing}`,
		outlineOffset: 0,
	},
	invalid: { borderColor: color.danger },
	disabled: { backgroundColor: color.raised, color: color.muted },
	// a blinking caret in the empty box that takes the next digit
	caret: {
		width: 1.5,
		height: 22,
		backgroundColor: color.fg,
		// under reduced motion the caret holds steady
	},
	// the real input covers the boxes, so a tap anywhere on them focuses it; its own text is invisible
	input: {
		position: "absolute",
		inset: 0,
		inlineSize: "100%",
		blockSize: "100%",
		margin: 0,
		padding: 0,
		borderWidth: 0,
		opacity: 0,
		backgroundColor: "transparent",
		color: "transparent",
		caretColor: "transparent",
		fontSize: font.lg,
		// eslint-disable-next-line no-restricted-syntax -- the hidden input's caret steps one box per digit
		letterSpacing: "1em",
		cursor: { default: "text", ":disabled": "not-allowed" },
		outline: "none",
	},
})

/** A row of boxes for a one-time code, backed by one input. */
export const CodeField = /* @__PURE__ */ Html.component({
	name: "CodeField",
	props: CodeFieldProps,
	model: Schema.Struct({ focused: Schema.Boolean }),
	message: CodeFieldMessage,
	events: CodeFieldEvents,
	reads: { locale: localeSource },
	restore: false,
}).make({
	init: () => ({ focused: false }),
	update: {
		UpdatedInput: ($, { value }) => {
			const length = $.props.length ?? 6
			const digits = codeDigits(value, length)
			if (digits === $.props.value) return $.model
			const step = $.emit(CodeFieldEvents.RequestedChange({ value: digits }))
			return digits.length === length ? step.emit(CodeFieldEvents.RequestedFill({ value: digits })) : step
		},
		FocusedInput: ($) => $.evolve({ focused: true }),
		BlurredInput: ($) => $.evolve({ focused: false }),
	},
	view: (h, { focused }) => {
		const props = h.props
		const length = props.length ?? 6
		const value = codeDigits(props.value, length)
		const half = length === 6 ? 3 : length
		const cell = (i: number) => {
			const active = focused && (i === value.length || (value.length === length && i === length - 1))
			return h.span
				.key(String(i))
				.attrs(sx(styles.cell, props.invalid && styles.invalid, props.disabled && styles.disabled, active && styles.active))
				.children(value[i] ?? (active && i === value.length ? h.span.attrs(sx(styles.caret, blinking)) : ""))
		}
		const cells = Array.from({ length }, (_, i) => i)
		return h.div.attrs(sx(styles.root)).children(
			h.div.attrs({ "aria-hidden": "true", ...sx(styles.group) }).children(cells.slice(0, half).map(cell)),
			half < length && h.span.attrs({ "aria-hidden": "true", ...sx(styles.dash) }),
			half < length && h.div.attrs({ "aria-hidden": "true", ...sx(styles.group) }).children(cells.slice(half).map(cell)),
			h.input
				.ref(CodeInputRef)
				.attrs({
					id: props.id,
					name: "code",
					type: "text",
					inputmode: "numeric",
					autocomplete: "one-time-code",
					maxlength: String(length + 2),
					spellcheck: "false",
					"aria-label": props.label,
					"aria-invalid": props.invalid === true ? "true" : undefined,
					"aria-describedby": props.describedBy,
					...sx(styles.input),
				})
				.disabled(props.disabled === true)
				.value(value)
				.on("input", ({ value }) => CodeFieldMessage.UpdatedInput({ value }))
				.on("focus", () => CodeFieldMessage.FocusedInput())
				.on("blur", () => CodeFieldMessage.BlurredInput()),
		)
	},
})
