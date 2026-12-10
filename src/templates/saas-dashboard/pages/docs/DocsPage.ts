import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Kbd } from "../../../../Kbd.ts"
import { sx } from "../../../../Sx.ts"
import { color, corner, density, font, leading, space, stroke, weight } from "../../../../tokens.stylex.ts"
import { frame } from "../../../../AppFrame.ts"
import { articles } from "../../domain/Help.ts"

// `/docs`: short help for the team, each article folded until it's opened (../../domain/Help.ts).

const styles = stylex.create({
	body: { display: "grid", gap: space.md, alignContent: "start", width: "100%", maxWidth: 720, marginInline: "auto", boxSizing: "border-box", paddingBlock: space.xl,
		paddingInline: { default: space.xl, "@container (max-width: 639px)": space.lg } },
	intro: { display: "grid", gap: space.xs, marginBlockEnd: space.md },
	article: { borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card, backgroundColor: color.panel },
	summary: { display: "flex", alignItems: "center", minHeight: density.listRow, paddingInline: space.xl, fontWeight: weight.semibold, cursor: "pointer", borderRadius: corner.card,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` } },
	text: { display: "grid", gap: space.md, paddingInline: space.xl, paddingBlockEnd: space.xl, color: color.muted, fontSize: font.sm, lineHeight: leading.prose },
	para: { margin: 0 },
	keys: { display: "flex", flexWrap: "wrap", gap: space.md, alignItems: "center", color: color.muted, fontSize: font.sm },
})

export const DocsPage = <M>(h: Html.H<M>) =>
	h.div.attrs(sx(frame.page)).children(
		h.div.attrs(sx(frame.scroll)).children(h.div.attrs(sx(styles.body)).children(
			h.div.attrs(sx(styles.intro)).children(
				h.h1.attrs(sx(frame.title)).children("Help"),
				h.p.attrs(sx(styles.keys)).children("Press", Kbd(h, "mod+/", { size: "sm" }), "anywhere for every keyboard shortcut."),
			),
			...articles.map((a, i) => h.details.key(a.id).attrs({ id: a.id, open: i === 0 ? "" : undefined, ...sx(styles.article) }).children(
				h.summary.attrs(sx(styles.summary)).children(a.title),
				h.div.attrs(sx(styles.text)).children([...a.body, ...(a.keys === undefined ? [] : [a.keys])].map((p, j) => h.p.key(String(j)).attrs(sx(styles.para)).children(p))),
			)),
		)),
	)
