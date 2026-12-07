import * as stylex from "@stylexjs/stylex"
import { type Style, sx } from "../../src/Sx.ts"
import { color, family, motion, weight } from "../../src/tokens.stylex.ts"
import { stageMarker } from "./site.stylex.ts"

// An example on a component page: its tabs over a panel, the preview staged on a clean canvas or the
// code under its file tabs. ExampleBlock and Preview draw it; the phone stage uses it too.

const HOVER = "@media (hover: hover) and (pointer: fine)"

export const example = stylex.create({
	// one shrinkable column, so a wide preview or line of code scrolls inside its panel
	root: { display: "grid", gridTemplateColumns: "minmax(0, 1fr)", minWidth: 0 },
	bar: {
		display: "flex",
		alignItems: "end",
		justifyContent: "space-between",
		flexWrap: "wrap",
		rowGap: "0.5rem",
		columnGap: "1rem",
		marginBottom: "0.875rem",
		borderBottomWidth: 1,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
	},
	// under an example's title and sentence
	barBelowTitle: { marginTop: "0.25rem" },
	tools: { display: "flex", flexWrap: "wrap", alignItems: "center", rowGap: "0.5rem", columnGap: "0.75rem", marginBottom: "0.5rem", minWidth: 0, maxWidth: "100%" },
	panel: { position: "relative", minWidth: 0, borderWidth: 1, borderStyle: "solid", borderColor: color.line, borderRadius: "0.875rem", backgroundColor: color.panel, overflow: "hidden" },
	codePanel: { backgroundColor: color.raised },
})

export const stage = stylex.create({
	// a stage fits its example, with room around it; one that opens an overlay keeps room for it to open
	root: {
		minHeight: { default: "9rem", ":has([popovertarget], [aria-haspopup]:not([aria-haspopup=\"false\"]), [popover], dialog)": "24rem" },
		display: "grid",
		placeItems: "center",
		paddingTop: "clamp(1.75rem, 5vw, 2.5rem)",
		paddingBottom: "clamp(1.75rem, 5vw, 2.5rem)",
		paddingLeft: "clamp(1rem, 4vw, 2.5rem)",
		paddingRight: "clamp(1rem, 4vw, 2.5rem)",
		containerType: "inline-size",
		viewTransitionName: "example-stage",
	},
	// the page's first example, under its title
	top: { minHeight: "12rem" },
	// `example.stage: "fill"`: grids, boards and other wide views span the stage
	fill: { placeItems: "stretch", paddingTop: "1.25rem", paddingBottom: "1.25rem", paddingLeft: "1.25rem", paddingRight: "1.25rem" },
	section: {
		placeItems: "stretch",
		alignContent: "start",
		paddingTop: "clamp(1rem, 3vw, 1.75rem)",
		paddingBottom: "clamp(1rem, 3vw, 1.75rem)",
		paddingLeft: "clamp(1rem, 3vw, 1.75rem)",
		paddingRight: "clamp(1rem, 3vw, 1.75rem)",
	},
	phone: { paddingTop: "2rem", paddingBottom: "2rem" },
	// the example in one shrinkable column: centered at its own width, or across the stage
	inner: { width: "100%", minWidth: 0, display: "grid", gridTemplateColumns: "minmax(0, 1fr)", justifyItems: "center" },
	innerFill: { justifyItems: "stretch" },
	innerSection: { display: "block" },
	// the overlay at rest under its trigger, a picture that steps aside while the real one is open
	withStill: { display: "grid", justifyItems: "center", gap: "1.5rem", width: "100%" },
	still: {
		display: "grid",
		justifyItems: "center",
		width: "100%",
		pointerEvents: "none",
		userSelect: "none",
		visibility: {
			default: null,
			[stylex.when.ancestor(":has(:is(:popover-open:not(:empty), dialog[open], [data-popup-open]):not([data-still], [data-still] *))", stageMarker)]: "hidden",
		},
	},
	// the native view, drawn at build time (scripts/phones.ts), at a phone's size in points
	phoneFrame: {
		position: "relative",
		width: "360px",
		// the frame's ring sits outside it, so it stays clear of the stage's edges on a phone
		maxWidth: "calc(100% - 18px)",
		height: "640px",
		borderRadius: "44px",
		overflow: "hidden",
		boxShadow: "0 0 0 8px #111, 0 0 0 9px rgb(127 127 127 / .25), 0 24px 60px rgb(0 0 0 / .18)",
		color: color.muted,
		fontFamily: family.sans,
		fontSize: "0.875rem",
		display: "grid",
		placeContent: "center",
		textAlign: "center",
	},
})

/** Pieces of the Code tab: the file tabs over the source, and the line about other pieces it uses. */
export const codeTab = stylex.create({
	head: {
		display: "flex",
		alignItems: "center",
		justifyContent: "space-between",
		gap: "0.5rem",
		paddingTop: "0.375rem",
		paddingRight: "0.375rem",
		paddingBottom: "0.375rem",
		paddingLeft: "0.5rem",
		borderBottomWidth: 1,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
		backgroundColor: color.raised,
	},
	files: { display: "flex", gap: "0.125rem", minWidth: 0, overflowX: "auto", overscrollBehaviorX: "contain", scrollbarWidth: "none" },
	file: {
		paddingBlock: "0.3125rem",
		paddingInline: "0.625rem",
		borderWidth: 0,
		borderRadius: "0.4375rem",
		backgroundColor: { default: "transparent", ":is([aria-pressed=true])": color.selected },
		color: { default: color.muted, ":is([aria-pressed=true])": color.fg, [HOVER]: { default: color.muted, ":is([aria-pressed=true])": color.fg, ":hover": color.fg } },
		fontFamily: family.mono,
		fontSize: "0.8125rem",
		fontWeight: weight.regular,
		lineHeight: "1.125rem",
		whiteSpace: "nowrap",
		cursor: "pointer",
		transitionProperty: "color, background-color",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
	},
	uses: { borderBottomWidth: 1, borderBottomStyle: "solid", borderBottomColor: color.line },
	usesText: { margin: 0, paddingTop: "0.75rem", paddingInline: "1rem", color: color.muted, fontSize: "0.8125rem", textWrap: "pretty" },
})

const waitIn = stylex.keyframes({ from: { opacity: 0 } })

const wait = stylex.create({
	// a quick load shows nothing: the message only appears if the wait passes half a second
	root: {
		display: "grid",
		minHeight: "12rem",
		placeItems: "center",
		textAlign: "center",
		color: color.muted,
		fontSize: "0.875rem",
		animationName: waitIn,
		animationDuration: motion.base,
		animationTimingFunction: motion.easeOut,
		animationDelay: "500ms",
		animationFillMode: "backwards",
	},
	code: { minHeight: "6rem" },
})

/** A part of the page still loading, or failed to: `h.p.attrs(waitAttrs()).children("Loading…")`. */
export const waitAttrs = (code = false, style?: Style) => ({ role: "status" as const, "data-preview-wait": "", ...sx(wait.root, code && wait.code, style) })
