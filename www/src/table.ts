import * as stylex from "@stylexjs/stylex"
import { color, family, leading, tracking, weight } from "../../src/tokens.stylex.ts"
import { syntax, tone } from "./site.stylex.ts"
import { sx } from "../../src/Sx.ts"

// The reference tables on a component page: its API and its keys. On a phone each row becomes a
// card, the name and type on top, then the rest under small labels, so nothing hides behind a
// sideways scroll.

const PHONE = "@media (max-width: 639px)"

export const table = stylex.create({
	scroll: {
		minWidth: 0,
		overflowX: "auto",
		overscrollBehaviorX: "contain",
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: "0.75rem",
		outlineOffset: { default: null, ":focus-visible": "-2px" },
	},
	root: { width: "100%", minWidth: { default: "36rem", [PHONE]: 0 }, borderCollapse: "collapse", fontSize: "0.84375rem", lineHeight: leading.body },
	keyboard: { minWidth: "28rem" },
	head: { display: { default: null, [PHONE]: "none" } },
	th: {
		paddingBlock: "0.625rem",
		paddingInline: "0.875rem",
		borderBottomWidth: 1,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
		backgroundColor: color.raised,
		color: color.muted,
		fontSize: "0.75rem",
		fontWeight: weight.medium,
		textAlign: "start",
		whiteSpace: "nowrap",
	},
	row: {
		display: { default: null, [PHONE]: "grid" },
		gap: "0.375rem",
		paddingBlock: { default: null, [PHONE]: "0.75rem" },
		paddingInline: { default: null, [PHONE]: "0.875rem" },
		borderBottomWidth: { default: 1, ":last-child": 0 },
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
	},
	td: {
		paddingBlock: { default: "0.75rem", [PHONE]: 0 },
		paddingInline: { default: "0.875rem", [PHONE]: 0 },
		verticalAlign: "top",
		color: tone.text,
	},
	// the name column, and a props table's default column, stay on one line
	nowrap: { whiteSpace: { default: "nowrap", [PHONE]: "normal" } },
	wide: { width: { default: "30%", [PHONE]: "auto" } },
	empty: { display: { default: null, [PHONE]: "none" } },
	// a pseudo-element's style holds no conditions: the cell says whether its label shows
	defaultLabel: {
		"--cell-label": { default: "none", [PHONE]: '"Default "' },
		"::before": { content: "var(--cell-label)", color: color.muted, fontSize: "0.75rem" },
	},
	keys: { width: "14rem", whiteSpace: "normal" },
})

export const api = stylex.create({
	// one shrinkable column, so a table scrolls inside it
	entry: { display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: "0.625rem", minWidth: 0 },
	title: { display: "flex", alignItems: "center", gap: "0.625rem", marginTop: "0.75rem", fontSize: "1rem", fontWeight: weight.semibold, letterSpacing: tracking.title },
	subtitle: { marginTop: "0.5rem", fontSize: "0.8125rem", fontWeight: weight.medium, color: color.muted },
	kind: {
		paddingBlock: "0.125rem",
		paddingInline: "0.5rem",
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: "999px",
		color: color.muted,
		fontSize: "0.6875rem",
		fontWeight: weight.medium,
		letterSpacing: tracking.label,
	},
	name: { color: color.fg, fontSize: "0.8125rem", fontWeight: weight.medium },
	required: { marginInlineStart: "0.5rem", color: color.muted, fontSize: "0.6875rem" },
	type: {
		display: "inline",
		paddingBlock: "0.125rem",
		paddingInline: "0.375rem",
		borderRadius: "0.3125rem",
		backgroundColor: color.selected,
		color: syntax.type,
		fontSize: "0.75rem",
		lineHeight: leading.prose,
		overflowWrap: "anywhere",
		boxDecorationBreak: "clone",
		WebkitBoxDecorationBreak: "clone",
	},
	plain: { color: color.fg },
	none: { color: color.faint },
	slot: { fontSize: "0.8125rem" },
})

export const keys = stylex.create({
	// a combination: its caps side by side
	combo: {
		display: "inline-flex",
		alignItems: "center",
		gap: "0.125rem",
		marginBlock: "0.125rem",
		color: color.muted,
		fontFamily: family.sans,
		fontSize: "0.6875rem",
		fontWeight: weight.medium,
		lineHeight: leading.solid,
	},
	cap: {
		minWidth: "1.375rem",
		paddingBlock: "0.25rem",
		paddingInline: "0.375rem",
		borderWidth: 1,
		borderBottomWidth: 2,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: "0.3125rem",
		backgroundColor: color.raised,
		color: color.fg,
		fontFamily: family.sans,
		fontSize: "0.6875rem",
		fontWeight: weight.medium,
		lineHeight: leading.solid,
		textAlign: "center",
	},
	note: { marginTop: "0.75rem", color: color.muted, fontSize: "0.8125rem" },
})

/** A table's sideways scroll: a named region that takes focus, so a keyboard can scroll it too. */
export const scrollRegion = (label: string) => ({ role: "region" as const, "aria-label": label, tabindex: "0", ...sx(table.scroll) })
