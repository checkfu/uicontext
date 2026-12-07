import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { buttonStyle } from "../../../../src/Button.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, corner, elevation, font, space, family } from "../../../../src/tokens.stylex.ts"

// The share popover as it looks open, drawn at rest under its button.

const styles = stylex.create({
	surface: {
		display: "grid",
		gap: space.sm,
		padding: space.md,
		inlineSize: 300,
		maxInlineSize: "100%",
		boxSizing: "border-box",
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.card,
		backgroundColor: color.overlay,
		boxShadow: elevation.menu,
	},
	title: { margin: 0, fontSize: font.base, fontWeight: 600 },
	text: { margin: 0, fontSize: font.sm, color: color.muted },
	row: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.md },
	link: { minInlineSize: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontFamily: family.mono, fontSize: font.xs },
})

export const SharePopoverStill = <M>(h: Html.H<M>) =>
	h.div.attrs(sx(styles.surface)).children(
		h.p.attrs(sx(styles.title)).children("Share this report"),
		h.p.attrs(sx(styles.text)).children("Anyone in the workspace with the link can view it."),
		h.div.attrs(sx(styles.row)).children(
			h.span.attrs(sx(styles.link)).children("northpeak.app/r/weekly-ops"),
			h.span.attrs(sx(...buttonStyle({ size: "sm" }))).children("Copy link"),
		),
	)
