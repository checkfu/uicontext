import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { QrCode } from "../../../../src/QrCode.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, corner, font, space, stroke } from "../../../../src/tokens.stylex.ts"

const styles = stylex.create({
	ticket: {
		display: "grid", gridTemplateColumns: "minmax(0, 1fr) auto", alignItems: "center", gap: space.lg, inlineSize: "min(100%, 26rem)", boxSizing: "border-box",
		padding: space.lg, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card, backgroundColor: color.panel,
	},
	details: { display: "grid", gap: space.xs, minInlineSize: 0 },
	event: { margin: 0, fontSize: font.lg, fontWeight: 600 },
	meta: { margin: 0, fontSize: font.sm, color: color.muted },
	seat: { margin: 0, fontSize: font.sm, fontWeight: 500 },
})

export const Ticket = <M>(h: Html.H<M>) =>
	h.article.attrs({ "aria-label": "Ticket", ...sx(styles.ticket) }).children(
		h.div.attrs(sx(styles.details)).children(
			h.h3.attrs(sx(styles.event)).children("Harbor Street Sessions"),
			h.p.attrs(sx(styles.meta)).children("Sat, Dec 12 · Doors 7:30 PM"),
			h.p.attrs(sx(styles.seat)).children("General admission · 1 of 2"),
		),
		QrCode(h, { value: "HSS-1212-000417", label: "Ticket", level: "H", size: 120, caption: true }),
	)

export const example = { title: "A ticket", description: "Level H survives a cracked screen or a thumb over a corner; the number under it is for the door staff to type.", order: 2 }
