import type { Html } from "effect/ui/html"
import { Schema } from "effect"
import * as stylex from "@stylexjs/stylex"
import { sx } from "../../src/Sx.ts"
import type { Style } from "../../src/Sx.ts"
import { color, family, motion } from "../../src/tokens.stylex.ts"
import * as themeStyles from "../../src/themes.stylex.ts"
import { themeNames } from "../../src/themeValues.ts"

/** The registry's themes a preview can be shown in; the default follows the page's appearance. */
export const PreviewTheme = Schema.Literals(["default", ...themeNames])
export type PreviewTheme = typeof PreviewTheme.Type

export const previewThemes: Readonly<Record<PreviewTheme, ReadonlyArray<Style>>> = {
	default: [],
	midnight: themeStyles.midnight,
	ink: themeStyles.ink,
	slate: themeStyles.slate,
	paper: themeStyles.paper,
	parchment: themeStyles.parchment,
	carbon: themeStyles.carbon,
	glass: themeStyles.glass,
	sunburst: themeStyles.sunburst,
}

const HOVER = "@media (hover: hover) and (pointer: fine)"
const COARSE = "@media (pointer: coarse)"

const toggle = stylex.create({
	// hidden, it keeps its room, so the tabs beside it don't move under the pointer
	group: {
		display: "flex",
		visibility: { default: null, ":is([hidden])": "hidden" },
		padding: "0.125rem",
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: "0.4375rem",
	},
	button: {
		minWidth: { default: "2.25rem", [COARSE]: "2.75rem" },
		minHeight: { default: "1.5rem", [COARSE]: "2.5rem" },
		paddingBlock: 0,
		paddingInline: "0.375rem",
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: "transparent",
		borderRadius: "0.3125rem",
		backgroundColor: { default: "transparent", ":is([aria-pressed=true])": color.selected },
		color: { default: color.muted, ":is([aria-pressed=true])": color.fg, [HOVER]: { default: color.muted, ":is([aria-pressed=true])": color.fg, ":hover": color.fg } },
		fontFamily: family.sans,
		fontSize: "0.6875rem",
		fontWeight: 500,
		lineHeight: 1,
		letterSpacing: "0.04em",
		cursor: "pointer",
		scale: { default: null, ":active": motion.press },
		transitionProperty: "color, background-color",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
	},
})
