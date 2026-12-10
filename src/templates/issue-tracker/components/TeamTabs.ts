import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { ColorDot } from "../../../ColorDot.ts"
import { sx } from "../../../Sx.ts"
import { color, corner, font, space, stroke, weight } from "../../../tokens.stylex.ts"
import type { LiveTeam } from "../domain/Workspace.ts"

// The teams as links in a row, the current one pressed: a page that shows one team at a time.

const styles = stylex.create({
	tabs: { display: "flex", flexWrap: "wrap", gap: space.xs, margin: 0, padding: 0, listStyle: "none" },
	tab: {
		display: "inline-flex", alignItems: "center", gap: space.xs, paddingBlock: space.xs, paddingInline: space.md, borderRadius: corner.pill,
		borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, color: color.muted, fontSize: font.sm, textDecoration: "none",
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover }, ":active": color.hover },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	tabOn: { color: color.fg, backgroundColor: color.selected, borderColor: color.controlLine, fontWeight: weight.medium },
})

/** The team `id` names, or the first of `teams`, the workspace's teams not archived. */
export const teamOrFirst = (teams: ReadonlyArray<LiveTeam>, id: string | null): LiveTeam | undefined => teams.find((t) => t.id === id) ?? teams[0]

export const TeamTabs = <M>(h: Html.H<M>, teams: ReadonlyArray<LiveTeam>, current: LiveTeam, href: (team: string) => string) =>
	h.nav.attrs({ "aria-label": "Teams" }).children(h.ul.attrs(sx(styles.tabs)).children(...teams.map((t) =>
		h.li.key(t.id).children(h.a.attrs({
			href: href(t.id),
			"aria-current": t.id === current.id ? "page" : undefined,
			...sx(styles.tab, t.id === current.id && styles.tabOn),
		}).children(ColorDot(h, { color: t.color }), t.name)))))
