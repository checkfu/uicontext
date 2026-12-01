import type { View } from "@effect/ui"
import type { Html } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { sx } from "./Sx.ts"
import { color, font, motion, radius, shadow, space } from "./tokens.stylex.ts"

// Buttons, text fields and small controls, as styles to spread with `sx` on native elements.

// A native select draws its own arrow; hide it and draw a small chevron with two gradient strokes in
// the muted ink, so it follows the theme and color scheme, with room on the right so the value never
// runs under it.
const chevron =
	`linear-gradient(45deg, transparent calc(50% - .75px), ${color.muted} calc(50% - .75px), ${color.muted} calc(50% + .75px), transparent calc(50% + .75px)),
	linear-gradient(-45deg, transparent calc(50% - .75px), ${color.muted} calc(50% - .75px), ${color.muted} calc(50% + .75px), transparent calc(50% + .75px))`

export const button = stylex.create({
	base: {
		display: "inline-flex",
		alignItems: "center",
		justifyContent: "center",
		gap: space.sm,
		height: 32,
		paddingInline: space.lg,
		borderRadius: radius.md,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: "transparent",
		fontFamily: "inherit",
		fontSize: font.base,
		fontWeight: 500,
		cursor: "default",
		transitionProperty: "background-color, border-color, filter, opacity",
		transitionTimingFunction: motion.ease,
		transitionDuration: motion.fast,
		opacity: { default: 1, ":disabled": 0.5 },
		outline: { default: "none", ":focus-visible": `2px solid ${color.accent}` },
		outlineOffset: 2,
	},
	primary: {
		backgroundColor: color.accent,
		color: color.accentFg,
		filter: { default: "none", ":hover:not(:disabled)": "brightness(1.1)" },
	},
	secondary: {
		backgroundColor: { default: color.panel, ":hover": color.hover },
		borderColor: color.line,
		color: color.fg,
		boxShadow: shadow.sm,
	},
	ghost: {
		backgroundColor: { default: "transparent", ":hover": color.hover },
		color: { default: color.muted, ":hover": color.fg },
	},
	icon: { width: 28, height: 28, paddingInline: 0 },
	full: { width: "100%" },
})

export const field = stylex.create({
	label: { display: "flex", flexDirection: "column", gap: space.sm, fontSize: font.sm, color: color.muted },
	input: {
		boxSizing: "border-box",
		height: 32,
		paddingInline: space.lg,
		borderRadius: radius.md,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: { default: color.controlLine, ":focus-visible": color.fg },
		backgroundColor: color.panel,
		color: color.fg,
		fontFamily: "inherit",
		fontSize: { default: font.base, "@media (pointer: coarse)": "1rem" },
		outline: { default: "none", ":focus": "2px solid transparent" },
		boxShadow: { default: "none", ":focus-visible": `0 0 0 3px color-mix(in srgb, ${color.fg} 8%, transparent)` },
		transitionProperty: "border-color, box-shadow",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
		appearance: { default: null, ":is(select)": "none" },
		backgroundImage: { default: null, ":is(select)": chevron },
		backgroundRepeat: "no-repeat",
		backgroundPosition: "right 16px center, right 12px center",
		backgroundSize: "4px 4px",
		paddingInlineEnd: { default: null, ":is(select)": 32 },
		cursor: { default: null, ":is(select)": "pointer" },
		"::placeholder": { color: color.faint },
	},
	bare: {
		flexGrow: 1,
		height: 28,
		borderWidth: 0,
		padding: 0,
		backgroundColor: "transparent",
		color: color.fg,
		fontFamily: "inherit",
		fontSize: { default: font.base, "@media (pointer: coarse)": "1rem" },
		outline: { default: null, ":focus-visible": `2px solid ${color.focusRing}` },
		outlineOffset: 2,
		"::placeholder": { color: color.faint },
	},
	error: { margin: 0, fontSize: font.sm, color: color.danger },
	hint: { fontSize: font.sm, color: color.faint },
})

/** A label above its control. */
export const Field = <M, C extends View.Children<M>>(
	h: Html.H<M>,
	options: { readonly label: string; readonly children: C },
) => h.label.attrs(sx(field.label)).children(options.label, options.children)
