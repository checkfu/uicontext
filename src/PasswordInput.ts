import type { Renderer } from "effect/ui"
import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { type FieldControlAttrs, Input } from "./FormControls.ts"
import { iconStroke } from "./IconStroke.ts"
import { eyeMark, eyeOffMark } from "./icons/eye.ts"
import { labels } from "./Locale.ts"
import { passwordInputLabels } from "./locale/en/passwordInput.ts"
import { sx } from "./Sx.ts"
import { color, corner, space, stroke } from "./tokens.stylex.ts"

const { t } = labels(passwordInputLabels)

// PasswordInput: a password with a button inside its end that shows what's typed. The caller keeps
// the value and whether it shows, so a form can hide it again as it's sent:
//
//   FormField(h, { id: "password", label: "Password" }, (field) =>
//     PasswordInput(h, { field, value: model.password, shown: model.shown, autocomplete: "current-password",
//       onInput: (value) => Msg.UpdatedPassword({ password: Redacted.make(value) }), onToggleShown: Msg.ToggledShown() }))
//
// The button's name says what a press does, Show password or Hide password, so it isn't also a pressed toggle.

const styles = stylex.create({
	row: { position: "relative", display: "flex" },
	input: { paddingInlineEnd: 44 },
	show: {
		position: "absolute",
		// a finger gets the input's whole height
		insetInlineEnd: { default: space.xxs, "@media (pointer: coarse)": 0 },
		insetBlock: { default: space.xxs, "@media (pointer: coarse)": 0 },
		display: "grid",
		placeItems: "center",
		aspectRatio: "1",
		padding: 0,
		borderWidth: 0,
		borderRadius: corner.tag,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
})

export interface PasswordInputOptions<M> {
	/** a FormField's attributes: its label names the input */
	readonly field: FieldControlAttrs
	readonly value: string
	readonly shown: boolean
	/** `current-password` to sign in, `new-password` to make one */
	readonly autocomplete: "current-password" | "new-password"
	/** the form field's name; `password` by default */
	readonly name?: string
	readonly disabled?: boolean
	readonly onInput: (value: string) => M
	readonly onToggleShown: M
	/** a ref, to move focus here when a submit finds it empty */
	readonly ref?: Renderer.Ref<HTMLInputElement>
}

/** A password input with a Show button inside its end. */
export const PasswordInput = <M>(h: Html.H<M>, options: PasswordInputOptions<M>) => {
	const input = Input(h, { invalid: options.field["aria-invalid"] === "true", style: styles.input })
		.attrs({
			...options.field,
			type: options.shown ? "text" : "password",
			name: options.name ?? "password",
			autocomplete: options.autocomplete,
			spellcheck: "false",
			autocapitalize: "off",
		})
		.disabled(options.disabled === true)
		.value(options.value)
		.on("input", ({ value }) => options.onInput(value))
	return h.span.attrs(sx(styles.row)).children(
		options.ref === undefined ? input : input.ref(options.ref),
		h.button
			.attrs({
				type: "button",
				"aria-label": t(h, options.shown ? "passwordInput.hide" : "passwordInput.show"),
				"aria-controls": options.field.id,
				...sx(styles.show),
			})
			.on("click", options.onToggleShown)
			.children(
				h.svg.attrs({ width: "16", height: "16", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "1.75", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true", ...sx(iconStroke.w175) })
					.children(h.path.attr("d", options.shown ? eyeOffMark : eyeMark)),
			),
	)
}
