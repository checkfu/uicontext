import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { sx } from "../Sx.ts"
import { color, corner, font, leading, space, stroke, tracking, weight } from "../tokens.stylex.ts"
import { firstLetter } from "../domain/Format.ts"

export const workspace = stylex.create({
	frame: { backgroundColor: color.panel, color: color.fg, minWidth: 0, containerType: "inline-size" },
	header: {
		display: "grid", gap: space.sm, paddingBlock: space.xl, paddingInline: space.xxl,
		borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line,
	},
	trail: { display: "flex", alignItems: "center", gap: space.sm, color: color.muted, fontSize: font.sm },
	mark: { display: "grid", placeItems: "center", width: 20, height: 20, borderRadius: corner.tag, backgroundColor: color.accent, color: color.accentFg, fontSize: font.xs, fontWeight: weight.semibold },
	title: { margin: 0, fontSize: font.xl, letterSpacing: tracking.title, fontWeight: weight.semibold, lineHeight: leading.title },
	columns: {
		display: "grid",
		gridTemplateColumns: { default: "minmax(0, 1fr) minmax(0, 1fr)", "@container (max-width: 650px)": "minmax(0, 1fr)" },
		alignItems: "stretch",
	},
	mainWide: { gridTemplateColumns: { default: "minmax(0, 1.55fr) minmax(0, 1fr)", "@container (max-width: 650px)": "minmax(0, 1fr)" } },
	pane: { padding: space.xxl, minWidth: 0, display: "grid", alignContent: "start", gap: space.lg },
	secondary: {
		borderInlineStartWidth: { default: 1, "@container (max-width: 650px)": 0 },
		borderInlineStartStyle: "solid", borderInlineStartColor: color.line,
		borderBlockStartWidth: { default: 0, "@container (max-width: 650px)": 1 },
		borderBlockStartStyle: "solid", borderBlockStartColor: color.line,
		backgroundColor: color.app,
	},
	subtitle: { margin: 0, fontSize: font.sm, fontWeight: weight.semibold, letterSpacing: tracking.title },
	muted: { margin: 0, color: color.muted, fontSize: font.sm, lineHeight: leading.body },
})

export const WorkspaceFrame = <M, R>(h: Html.H<M>, name: string, title: string, children: View.Input<M, R>) =>
	h.section.attrs({ "aria-label": title, ...sx(workspace.frame) }).children(
		h.header.attrs(sx(workspace.header)).children(
			h.div.attrs(sx(workspace.trail)).children(
				h.span.attrs({ "aria-hidden": "true", ...sx(workspace.mark) }).children(firstLetter(name)),
				name,
			),
			h.h2.attrs(sx(workspace.title)).children(title),
		),
		children,
	)
