import type { Html } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { GlyphView } from "../../../../src/Glyph.ts"
import { Kbd } from "../../../../src/Kbd.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, font, radius, shadow, space } from "../../../../src/tokens.stylex.ts"

// The palette the demo opens, drawn at rest under its trigger.

const styles = stylex.create({
	palette: {
		boxSizing: "border-box",
		width: "min(100%, 30rem)",
		overflow: "hidden",
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: radius.xl,
		backgroundColor: color.overlay,
		color: color.fg,
		boxShadow: shadow.lg,
		fontSize: font.sm,
		textAlign: "start",
	},
	context: { paddingInline: space.lg, paddingTop: space.md, fontSize: font.xs, color: color.muted },
	search: {
		display: "flex",
		alignItems: "center",
		gap: space.md,
		height: 44,
		paddingInline: space.lg,
		borderBottomWidth: 1,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
		color: color.faint,
		fontSize: font.base,
	},
	group: { display: "grid", padding: space.xs },
	groupLabel: { paddingInline: space.md, paddingBlock: space.xs, fontSize: font.xs, fontWeight: 500, color: color.muted },
	row: { display: "flex", alignItems: "center", gap: space.md, height: 34, paddingInline: space.md, borderRadius: radius.md },
	rowActive: { backgroundColor: color.selected },
	label: { flexGrow: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	hint: { color: color.muted, fontSize: font.xs },
})

const paletteRows = [
	{ group: "Issue", rows: [
		{ label: "Change status…", hint: "In Progress", keys: ["S"], active: true, glyph: true },
		{ label: "Assign to…", keys: ["A"] },
		{ label: "Copy issue link", keys: ["⌘", "⇧", "C"] },
	] },
	{ group: "Navigation", rows: [
		{ label: "Go to inbox", keys: ["G", "I"] },
		{ label: "Go to my issues", keys: ["G", "M"] },
	] },
] as const

export const IssueCommandsStill = <M>(h: Html.H<M>) =>
	h.div.attrs(sx(styles.palette)).children(
		h.div.attrs(sx(styles.context)).children("ENG-142 Sign-in link expires early"),
		h.div.attrs(sx(styles.search)).children("Type a command or search…"),
		paletteRows.map(({ group, rows }) =>
			h.div.key(group).attrs(sx(styles.group)).children(
				h.div.attrs(sx(styles.groupLabel)).children(group),
				rows.map((row) =>
					h.div.key(row.label).attrs(sx(styles.row, "active" in row && styles.rowActive)).children(
						"glyph" in row
							? GlyphView(h, { _tag: "Ring", color: color.caution, progress: 0.5, label: "In Progress" })
							: null,
						h.span.attrs(sx(styles.label)).children(row.label),
						"hint" in row ? h.span.attrs(sx(styles.hint)).children(row.hint) : null,
						Kbd(h, row.keys, { size: "sm" }),
					)),
			)),
	)
