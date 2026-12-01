import type { Html } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { type Style, sx } from "./Sx.ts"
import { buttonPrimary, buttonTone } from "./button.stylex.ts"
import { color, font, motion, radius, shadow, space } from "./tokens.stylex.ts"
import type { Emphasis, Size, Tone } from "./variants.ts"

// Button: a native <button>, so it's focusable, keyboard-operable and takes part in forms with no
// script. A view function: the caller adds `.on("click", ...)`, `.disabled(...)` and children.
//
//   Button(h, { tone: "accent" }).on("click", Msg.ClickedSave()).children("Save")

const styles = stylex.create({
	base: {
		display: "inline-flex",
		alignItems: "center",
		justifyContent: "center",
		gap: space.sm,
		flexShrink: 0,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: "transparent",
		borderRadius: radius.md,
		fontFamily: "inherit",
		fontWeight: 500,
		lineHeight: 1,
		whiteSpace: "nowrap",
		cursor: { default: "pointer", ":disabled": "not-allowed" },
		opacity: { default: 1, ":disabled": 0.5 },
		letterSpacing: "-0.005em",
		transitionProperty: "background-color, border-color, color, box-shadow, transform",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
		transform: { default: null, ":active:not(:disabled)": "scale(0.98)" },
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		outlineOffset: 2,
	},
	sm: { height: 28, paddingInline: space.md, gap: space.xs, fontSize: font.sm },
	md: { height: 32, paddingInline: space.lg, fontSize: font.sm },
	lg: { height: 40, paddingInline: space.xl, borderRadius: radius.lg, fontSize: font.base },
	iconOnly: { paddingInline: 0, aspectRatio: "1" },
	// emphasis × tone: the tone sets one custom property, the emphasis decides how it's used
	solid: {
		backgroundColor: {
			default: buttonTone.tone,
			":hover:not(:disabled)": `color-mix(in srgb, ${buttonTone.tone} 88%, black)`,
		},
		color: buttonTone.onTone,
	},
	soft: {
		backgroundColor: {
			default: `color-mix(in srgb, ${buttonTone.tone} 14%, ${color.panel})`,
			":hover:not(:disabled)": `color-mix(in srgb, ${buttonTone.tone} 22%, ${color.panel})`,
		},
		color: buttonTone.toneText,
	},
	outline: {
		backgroundColor: { default: "transparent", ":hover:not(:disabled)": color.hover },
		borderColor: `color-mix(in srgb, ${buttonTone.tone} 55%, ${color.lineStrong})`,
		color: buttonTone.toneText,
	},
	// a hairline and a soft drop on the panel, rather than a dark outline
	neutralOutline: {
		borderColor: color.lineStrong,
		backgroundColor: { default: color.panel, ":hover:not(:disabled)": color.hover },
		boxShadow: shadow.sm,
	},
	ghost: {
		backgroundColor: { default: "transparent", ":hover:not(:disabled)": color.hover },
		color: buttonTone.toneText,
	},
	pressed: { backgroundColor: color.selected, color: color.fg },
})

const neutralTone = stylex.createTheme(buttonTone, { tone: color.fg, onTone: color.panel, toneText: color.fg })
const accentTone = stylex.createTheme(buttonTone, {
	tone: color.accent,
	onTone: color.accentFg,
	toneText: color.accent,
})
const dangerTone = stylex.createTheme(buttonTone, {
	tone: color.danger,
	onTone: color.accentFg,
	toneText: color.danger,
})
const warningTone = stylex.createTheme(buttonTone, {
	tone: color.warning,
	onTone: color.accentFg,
	toneText: color.warning,
})
const successTone = stylex.createTheme(buttonTone, {
	tone: color.success,
	onTone: color.accentFg,
	toneText: color.success,
})
const infoTone = stylex.createTheme(buttonTone, { tone: color.info, onTone: color.accentFg, toneText: color.info })

const primaryTone = stylex.createTheme(buttonTone, {
	tone: buttonPrimary.tone,
	onTone: buttonPrimary.onTone,
	toneText: buttonPrimary.toneText,
})

const tones = {
	neutral: neutralTone,
	accent: accentTone,
	danger: dangerTone,
	warning: warningTone,
	success: successTone,
	info: infoTone,
	primary: primaryTone,
}

/**
 * Primary actions in ink (text color on paper, paper on ink) instead of the accent: set it on the
 * app's root (`sx(inkPrimary)`) when color stands for status or identity. A subtree may set it too.
 */
export const inkPrimary = stylex.createTheme(buttonPrimary, { tone: color.fg, onTone: color.panel, toneText: color.fg })

export interface ButtonOptions {
	readonly size?: Size
	/** a meaning, or "primary": the main action, accent unless the app sets `inkPrimary` */
	readonly tone?: Tone | "primary"
	readonly emphasis?: Emphasis
	/** a square button with only an icon; give it an aria-label */
	readonly iconOnly?: boolean
	readonly type?: "button" | "submit" | "reset"
	/** overrides, as StyleX styles */
	readonly style?: Style
}

/** The StyleX styles for a button, for an element that must look like one (a link, a menu trigger). */
export const buttonStyle = (options: ButtonOptions = {}): ReadonlyArray<Style> => {
	const tone = options.tone ?? "neutral"
	const emphasis = options.emphasis ?? (tone === "neutral" ? "outline" : "solid")
	return [
		styles.base,
		styles[options.size ?? "md"],
		tones[tone],
		styles[emphasis],
		(emphasis === "outline" && tone === "neutral") && styles.neutralOutline,
		options.iconOnly === true && styles.iconOnly,
		options.style,
	]
}

export const Button = <M>(h: Html.H<M>, options: ButtonOptions = {}) =>
	h.button.attrs({ type: options.type ?? "button", ...sx(...buttonStyle(options)) })

/**
 * A two-state button: `aria-pressed` follows the caller's Model. The caller flips it on click.
 *
 *   Toggle(h, { pressed: model.bold }).on("click", Msg.ToggledBold()).children("B")
 */
export const Toggle = <M>(h: Html.H<M>, options: ButtonOptions & { readonly pressed: boolean }) =>
	h.button.attrs({
		type: "button",
		"aria-pressed": options.pressed ? "true" : "false",
		...sx(...buttonStyle({ emphasis: "ghost", ...options }), options.pressed && styles.pressed),
	})
