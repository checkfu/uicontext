import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { sx } from "../../../../Sx.ts"
import { color, corner, font, space, stroke, weight } from "../../../../tokens.stylex.ts"
import { frame, PageBar } from "../../../../AppFrame.ts"
import { ColorDot } from "../../../../ColorDot.ts"
import { DocumentList } from "../../components/DocumentList.ts"
import { teams } from "../../domain/Workspace.ts"
import { IssueTrackerRoute, SIDEBAR } from "../../routes.ts"

// `/documents?team=`: the documents a team keeps on its own, apart from any project or issue: its
// handbook, its notes. The teams are tabs; a project's and an issue's documents are on their pages.

const styles = stylex.create({
	body: { width: "100%", maxWidth: 760, marginInline: "auto", paddingBlock: space.xl, paddingInline: { default: space.xl, "@container (max-width: 639px)": space.lg }, boxSizing: "border-box", display: "grid", gap: space.lg },
	tabs: { display: "flex", flexWrap: "wrap", gap: space.xs, margin: 0, padding: 0, listStyle: "none" },
	tab: {
		display: "inline-flex", alignItems: "center", gap: space.xs, paddingBlock: space.xs, paddingInline: space.md, borderRadius: corner.pill,
		borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, color: color.muted, fontSize: font.sm, textDecoration: "none",
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	tabOn: { color: color.fg, backgroundColor: color.selected, borderColor: color.controlLine, fontWeight: weight.medium },
})

export const DocumentsPage = Html.component({
	name: "DocumentsPage",
	props: Schema.Struct({ team: Schema.NullOr(Schema.String), now: Schema.String }),
	model: Schema.Struct({}),
	message: Schema.Never,
}).make({
	init: () => ({}),
	update: {},
	view: (h) => {
		const current = teams.find((t) => t.id === h.props.team) ?? teams[0]
		return h.div.attrs(sx(frame.page)).children(
			PageBar(h, { sidebarId: SIDEBAR, trail: [{ label: "Documents" }] }),
			h.div.attrs(sx(frame.scroll)).children(h.div.attrs(sx(styles.body)).children(
				h.nav.attrs({ "aria-label": "Teams" }).children(h.ul.attrs(sx(styles.tabs)).children(...teams.map((t) =>
					h.li.key(t.id).children(h.a.attrs({
						href: IssueTrackerRoute.print(IssueTrackerRoute.Documents({ search: { team: t.id } })),
						"aria-current": t.id === current.id ? "page" : undefined,
						...sx(styles.tab, t.id === current.id && styles.tabOn),
					}).children(ColorDot(h, { color: t.color }), t.name))))),
				DocumentList(h, { key: `docs:team:${current.id}`, props: { home: { _tag: "Team", team: current.id }, now: h.props.now, label: `${current.name} documents` } }),
			)),
		)
	},
})
