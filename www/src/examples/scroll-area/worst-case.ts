import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Avatar } from "../../../../src/Avatar.ts"
import { ScrollArea } from "../../../../src/ScrollArea.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, corner, font, space, stroke, family } from "../../../../src/tokens.stylex.ts"
import { workspace, worstPeople } from "../_shared/people.ts"
import { longUrl } from "../_shared/worst-data.ts"

const styles = stylex.create({
	wrap: { display: "grid", gap: space.xl, inlineSize: "min(100%, 18rem)" },
	box: { borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card, backgroundColor: color.panel },
	head: { paddingBlock: space.md, paddingInline: space.lg, fontSize: font.sm, fontWeight: 600, color: color.fg, borderBlockEndWidth: stroke.hairline, borderBlockEndStyle: "solid", borderBlockEndColor: color.line },
	scroll: { maxBlockSize: 240 },
	list: { margin: 0, padding: space.xs, listStyle: "none" },
	row: { display: "flex", alignItems: "center", gap: space.md, minBlockSize: 36, paddingInline: space.sm, fontSize: font.base, color: color.fg },
	name: { minInlineSize: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	log: { margin: 0, padding: space.md, fontFamily: family.mono, fontSize: font.xs, color: color.fg, whiteSpace: "pre" },
	empty: { margin: 0, padding: space.lg, fontSize: font.sm, color: color.muted },
})

const members = [...worstPeople, ...workspace]

const log = Array.from({ length: 80 }, (_, i) => `2031-09-14T23:59:${String(i % 60).padStart(2, "0")}Z  GET ${longUrl}&page=${i + 1}  200  ${(i * 37) % 900}ms`).join("\n")

// 1,292 members with names that break layouts, a log scrolling both ways with lines that never wrap, and nothing to scroll at all
export const ScrollAreaWorstCase = <M>(h: Html.H<M>) =>
	h.div.attrs(sx(styles.wrap)).children(
		h.div.attrs(sx(styles.box)).children(
			h.div.attrs(sx(styles.head)).children(`${members.length.toLocaleString("en-US")} members`),
			ScrollArea(h, {
				key: "members",
				label: "Members",
				style: styles.scroll,
				children: [
					h.ul.attrs(sx(styles.list)).children(
						members.map((m) =>
							h.li.key(m.id).attrs(sx(styles.row)).children(Avatar(h, { ...m, key: m.id, size: "xs", decorative: true }), h.span.attrs({ dir: "auto", ...sx(styles.name) }).children(m.name))),
					),
				],
			}),
		),
		h.div.attrs(sx(styles.box)).children(
			ScrollArea(h, { key: "log", label: "Request log", orientation: "both", style: styles.scroll, children: [h.pre.attrs(sx(styles.log)).children(log)] }),
		),
		h.div.attrs(sx(styles.box)).children(
			ScrollArea(h, { key: "none", label: "Pinned messages", style: styles.scroll, children: [h.p.attrs(sx(styles.empty)).children("No pinned messages.")] }),
		),
	)

export const example = { title: "Worst case", uses: "avatar" }
