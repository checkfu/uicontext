import type { Renderer } from "effect/ui"
import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import type { FieldControlAttrs } from "../../FormControls.ts"
import { Input } from "../../FormControls.ts"
import { sx } from "../../Sx.ts"
import { color, corner, font, motion, space, weight, stroke } from "../../tokens.stylex.ts"
import { PathIcon, eyeIcon, eyeOffIcon } from "./Icons.ts"

// A password field with a Show button inside it, and a strength meter for new passwords. The meter
// is advice, not a gate: the app's own rule (8 characters here) decides what's accepted. The score
// rewards length over symbol soup and marks the passwords everyone tries first.

export const MIN_PASSWORD = 8

const common = new Set([
	"password", "password1", "12345678", "123456789", "1234567890", "qwerty123", "qwertyuiop", "iloveyou",
	"letmein1", "welcome1", "admin123", "abc12345", "11111111", "00000000", "passw0rd", "sunshine",
])

export interface PasswordStrength {
	/** 0 too short or common, 1 weak, 2 fair, 3 good, 4 strong */
	readonly score: 0 | 1 | 2 | 3 | 4
	readonly label: string
	/** what would make it stronger, or null */
	readonly hint: string | null
}

/** How hard a password is to guess, from its length, its mix of characters and repeats. */
export const passwordStrength = (password: string): PasswordStrength => {
	const length = Array.from(password).length
	if (length === 0) return { score: 0, label: "", hint: null }
	if (length < MIN_PASSWORD) return { score: 0, label: "Too short", hint: `Use at least ${MIN_PASSWORD} characters.` }
	if (common.has(password.toLowerCase()) || /^(.)\1+$/u.test(password)) {
		return { score: 0, label: "Too common", hint: "This one is easy to guess. Try a short phrase." }
	}
	const kinds = [/[a-z]/u, /[A-Z]/u, /\d/u, /[^A-Za-z0-9]/u].filter((r) => r.test(password)).length
	const unique = new Set(password).size
	let points = (length >= 12 ? 2 : 1) + (length >= 16 ? 1 : 0) + (kinds >= 3 ? 1 : 0) + (kinds === 4 && length >= 12 ? 1 : 0)
	if (unique < length / 2) points -= 1
	const score = Math.max(1, Math.min(4, points)) as 1 | 2 | 3 | 4
	const label = ["", "Weak", "Fair", "Good", "Strong"][score]!
	const hint =
		score >= 4 ? null
			: length < 12 ? "Longer is stronger: try 12 or more characters."
				: kinds < 3 ? "Mix in capitals, numbers or symbols."
					: "Add a few more characters."
	return { score, label, hint }
}

const styles = stylex.create({
	row: { position: "relative", display: "flex" },
	input: { paddingInlineEnd: 44 },
	show: {
		position: "absolute",
		insetInlineEnd: space.xxs,
		insetBlock: space.xxs,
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
	meter: { display: "flex", flexDirection: "column", gap: space.sm },
	bars: { display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: space.xs },
	bar: {
		height: 4,
		borderRadius: corner.pill,
		backgroundColor: color.line,
		transitionProperty: "background-color",
		transitionDuration: motion.base,
		transitionTimingFunction: motion.easeOut,
	},
	weak: { backgroundColor: color.danger },
	fair: { backgroundColor: color.warning },
	good: { backgroundColor: color.success },
	strong: { backgroundColor: color.success },
	text: { margin: 0, display: "flex", flexWrap: "wrap", columnGap: space.sm, fontSize: font.sm, color: color.muted, minHeight: "1.5em" },
	label: { color: color.fg, fontWeight: weight.medium },
})

export interface PasswordInputOptions<M> {
	/** a FormField's attributes: its label names the input */
	readonly field: FieldControlAttrs
	readonly value: string
	readonly shown: boolean
	/** `current-password` to sign in, `new-password` to make one */
	readonly autocomplete: "current-password" | "new-password"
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
				"aria-label": options.shown ? "Hide password" : "Show password",
				"aria-controls": options.field.id,
				...sx(styles.show),
			})
			.on("click", options.onToggleShown)
			.children(PathIcon(h, options.shown ? eyeOffIcon : eyeIcon, 16)),
	)
}

const tones = [null, styles.weak, styles.fair, styles.good, styles.strong] as const

/** Four bars and a word for how strong a new password is, with what would make it stronger. */
export const StrengthMeter = <M>(h: Html.H<M>, password: string, id?: string) => {
	const strength = passwordStrength(password)
	return h.div.attrs({ id, ...sx(styles.meter) }).children(
		h.div.attrs({ "aria-hidden": "true", ...sx(styles.bars) }).children(
			[1, 2, 3, 4].map((n) =>
				h.span.attrs(sx(styles.bar, password !== "" && (strength.score === 0 ? n === 1 && styles.weak : n <= strength.score && tones[strength.score]))),
			),
		),
		h.p.attrs({ "aria-live": "polite", ...sx(styles.text) }).children(
			password === "" ? `Use ${MIN_PASSWORD} or more characters.` : [
				h.span.attrs(sx(styles.label)).children(strength.label),
				strength.hint !== null && h.span.children(strength.hint),
			],
		),
	)
}
