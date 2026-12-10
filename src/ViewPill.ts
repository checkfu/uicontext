import * as stylex from "@stylexjs/stylex"
import { color, corner, density, font, motion, space, state, stroke, weight } from "./tokens.stylex.ts"

/**
 * The one look for a page's views: a row of pills, the current one filled. Tabs (`variant: "pills"`)
 * and a filter bar's saved views both wear it.
 * @styling
 */
export const viewPill = stylex.create({
	list: { gap: space.xxs, padding: 0, borderRadius: 0, backgroundColor: "transparent", boxShadow: "none" },
	pill: {
		display: "inline-flex",
		alignItems: "center",
		gap: space.xs,
		justifyContent: "center",
		minHeight: density.control,
		minInlineSize: { default: null, "@media (pointer: coarse)": density.control },
		paddingInline: space.md,
		borderWidth: 0,
		borderRadius: corner.pill,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		fontFamily: "inherit",
		fontSize: font.meta,
		fontWeight: weight.medium,
		whiteSpace: "nowrap",
		cursor: { default: "pointer", ':is([aria-disabled="true"])': "not-allowed" },
		opacity: { default: 1, ':is([aria-disabled="true"])': state.disabled },
		// the highlight shows at once and fades out
		transitionProperty: "background-color, color",
		transitionDuration: { default: motion.hover, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "0s" } },
		transitionTimingFunction: motion.ease,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
	},
	current: {
		color: color.fg,
		backgroundColor: { default: color.selected, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.selected } },
	},
})
