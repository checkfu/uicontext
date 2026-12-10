import * as stylex from "@stylexjs/stylex"
import { color, corner, density, font, motion, space, stroke, weight, typography } from "../../../tokens.stylex.ts"

// Style atoms the admin's pages share: the page body, cards, tables and their rows. The frame (the
// sidebar and each page's header row) comes from the templates' shared Frame.

const narrow = "@container (max-width: 639px)"

export const admin = stylex.create({
	body: { inlineSize: "100%", maxInlineSize: 1240, marginInline: "auto", boxSizing: "border-box", paddingBlock: space.xl, paddingInline: { default: space.xl, [narrow]: space.lg }, display: "grid", gap: space.xl },
	head: { display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: space.md },
	title: { margin: 0, fontSize: font.xl, fontWeight: weight.semibold, letterSpacing: "-0.01em" },
	card: { display: "grid", gap: space.lg, alignContent: "start", padding: space.xl, borderRadius: corner.card, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, backgroundColor: color.panel, minInlineSize: 0 },
	cardTitle: { margin: 0, fontSize: font.base, fontFamily: typography.cardTitleFamily, fontWeight: typography.cardTitleWeight, letterSpacing: typography.cardTitleTracking },
	cardHead: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: space.md, flexWrap: "wrap" },
	muted: { margin: 0, color: color.muted, fontSize: font.sm, lineHeight: 1.5 },
	tableWrap: { overflowX: "auto", borderRadius: corner.card, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, backgroundColor: color.panel },
	table: { inlineSize: "100%", borderCollapse: "collapse", fontSize: font.sm, fontVariantNumeric: "tabular-nums" },
	th: {
		textAlign: "start", fontWeight: weight.medium, color: color.muted, paddingBlock: space.md, paddingInline: space.lg, whiteSpace: "nowrap",
		borderBlockEndWidth: stroke.hairline, borderBlockEndStyle: "solid", borderBlockEndColor: color.line, backgroundColor: color.raised,
	},
	td: { paddingBlock: space.md, paddingInline: space.lg, borderBlockEndWidth: stroke.hairline, borderBlockEndStyle: "solid", borderBlockEndColor: color.line, verticalAlign: "middle" },
	end: { textAlign: "end" },
	row: { backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } }, transitionProperty: "background-color", transitionDuration: motion.fast },
	rowLink: {
		color: color.fg, fontWeight: weight.medium, textDecoration: "none", borderRadius: `calc(${corner.control} - 2px)`,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		// the link covers the row, so the whole row opens it
		"::after": { content: '""', position: "absolute", inset: 0 },
	},
	relative: { position: "relative" },
	nowrap: { whiteSpace: "nowrap" },
	truncate: { display: "block", maxInlineSize: "28ch", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	thumb: { display: "block", inlineSize: 36, aspectRatio: "4 / 5", borderRadius: corner.tag, overflow: "hidden", flexShrink: 0 },
	cellWith: { display: "flex", alignItems: "center", gap: space.md, minInlineSize: 0 },
	toolbar: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.sm },
	search: { inlineSize: "min(100%, 16rem)", minBlockSize: density.control, blockSize: density.control, paddingBlock: 0, fontSize: font.sm },
	empty: { paddingBlock: 48 },
})
