import * as stylex from "@stylexjs/stylex"
import { color, family, leading, motion, weight } from "../../src/tokens.stylex.ts"

// The site's own buttons and tabs: pill links and buttons, and an underlined tab row whose indicator
// slides under the selected tab (TrackIndicator in Motion.ts places it).

const HOVER = "@media (hover: hover) and (pointer: fine)"

export const pill = stylex.create({
	root: {
		minHeight: "2.25rem",
		display: "inline-flex",
		gap: "0.45rem",
		alignItems: "center",
		justifyContent: "center",
		paddingInline: "1rem",
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: { default: color.line, [HOVER]: { default: color.line, ":hover": color.lineStrong } },
		borderRadius: "999px",
		backgroundColor: { default: color.panel, [HOVER]: { default: color.panel, ":hover": color.hover } },
		color: color.fg,
		fontFamily: family.sans,
		fontSize: "0.875rem",
		fontWeight: weight.medium,
		lineHeight: leading.solid,
		textDecoration: "none",
		whiteSpace: "nowrap",
		cursor: "pointer",
		scale: { default: null, ":active": motion.press },
		transitionProperty: "background-color, border-color, color, scale",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
	},
	primary: {
		borderColor: { default: color.fg, [HOVER]: { default: color.fg, ":hover": "transparent" } },
		backgroundColor: { default: color.fg, [HOVER]: { default: color.fg, ":hover": `color-mix(in srgb, ${color.fg} 86%, ${color.panel})` } },
		color: color.panel,
	},
	// links in a row that wraps
	row: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: "0.625rem" },
})

export const lineTabs = stylex.create({
	row: {
		position: "relative",
		display: "flex",
		alignItems: "stretch",
		gap: "1.25rem",
		// a pseudo-element's style holds no conditions: the row says whether its indicator shows and moves
		"--indicator-shown": { default: "0", ":is([data-indicator])": "1" },
		"--indicator-duration": { default: "0s", ":is([data-indicator=ready])": motion.move },
		"::after": {
			content: '""',
			position: "absolute",
			left: 0,
			bottom: -1,
			height: 2,
			width: "var(--indicator-width, 0)",
			translate: "var(--indicator-x, 0) 0",
			borderRadius: 2,
			backgroundColor: color.fg,
			opacity: "var(--indicator-shown)",
			// eslint-disable-next-line no-restricted-syntax -- the bar is 2px tall; its width animates cheaply
			transitionProperty: "translate, width",
			transitionDuration: "var(--indicator-duration)",
			transitionTimingFunction: motion.easeInOut,
		},
	},
	tab: {
		position: "relative",
		paddingBlock: "0.625rem",
		paddingInline: 0,
		borderWidth: 0,
		backgroundColor: "transparent",
		color: {
			default: color.muted,
			":is([aria-selected=true], [aria-pressed=true], [aria-current])": color.fg,
			[HOVER]: { default: color.muted, ":is([aria-selected=true], [aria-pressed=true], [aria-current])": color.fg, ":hover": color.fg },
		},
		fontFamily: family.sans,
		fontSize: "0.875rem",
		fontWeight: weight.medium,
		lineHeight: "1.25rem",
		cursor: "pointer",
		// a short word like "iOS" still takes a 44px tap: the gap between tabs holds the extra width
		"::before": { content: '""', position: "absolute", top: -2, bottom: -2, left: "50%", width: "max(100% + 1.25rem, 44px)", translate: "-50% 0" },
		scale: { default: null, ":active": motion.press },
		transitionProperty: "color, scale",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
	},
	// a lone tab, marked where no indicator slides
	current: {
		scale: null,
		"::after": { content: '""', position: "absolute", top: "auto", right: 0, bottom: -1, left: 0, height: 2, borderRadius: 2, backgroundColor: color.fg },
	},
})
