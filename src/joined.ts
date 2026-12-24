import * as stylex from "@stylexjs/stylex"
import type { ButtonOptions } from "./Button.ts"
import type { Style } from "./Sx.ts"
import { density, stroke } from "./tokens.stylex.ts"

// How buttons in one row square off and lap where they meet. ButtonGroup and a split button's Menu use
// it; it's apart from Button so an app with plain buttons doesn't carry it.

const joined = stylex.create({
	// each button laps the border of the one before it, and the focused one lies above both, so its ring is whole
	button: { position: "relative", zIndex: { default: null, ":focus-visible": 1 }, transform: "none", maxInlineSize: "none" },
	// a label gives way before the row runs out of its space
	label: { flexShrink: 1, minInlineSize: { default: 0, "@media (pointer: coarse)": density.control } },
	after: { marginInlineStart: `calc(-1 * ${stroke.hairline})`, borderStartStartRadius: 0, borderEndStartRadius: 0 },
	before: { borderStartEndRadius: 0, borderEndEndRadius: 0 },
	// a filled button has no border of its own to part it from the one before
	line: { borderInlineStartColor: "color-mix(in srgb, currentColor 35%, transparent)" },
})

/** The style of button `index` in a row of `count` joined ones: square where it meets a neighbour. `ButtonGroup` hands it out. */
export const joinedStyle = (index: number, count: number, options: Pick<ButtonOptions, "emphasis" | "iconOnly">): Style => [
	joined.button,
	options.iconOnly !== true && joined.label,
	index > 0 && joined.after,
	index > 0 && (options.emphasis === "solid" || options.emphasis === "soft") && joined.line,
	index < count - 1 && joined.before,
]
