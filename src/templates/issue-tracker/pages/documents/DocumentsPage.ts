import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { sx } from "../../../../Sx.ts"
import { space } from "../../../../tokens.stylex.ts"
import { frame, PageBar } from "../../../../AppFrame.ts"
import { DocumentList } from "../../components/DocumentList.ts"
import { teamOrFirst, TeamTabs } from "../../components/TeamTabs.ts"
import { IssueTrackerRoute, SIDEBAR } from "../../routes.ts"

// `/documents?team=`: the documents a team keeps on its own, apart from any project or issue: its
// handbook, its notes. The teams are tabs; a project's and an issue's documents are on their pages.

const styles = stylex.create({
	body: { width: "100%", maxWidth: 760, marginInline: "auto", paddingBlock: space.xl, paddingInline: { default: space.xl, "@container (max-width: 639px)": space.lg }, boxSizing: "border-box", display: "grid", gap: space.lg },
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
		const current = teamOrFirst(h.props.team)
		return h.div.attrs(sx(frame.page)).children(
			PageBar(h, { sidebarId: SIDEBAR, trail: [{ label: "Documents" }] }),
			h.div.attrs(sx(frame.scroll)).children(h.div.attrs(sx(styles.body)).children(
				TeamTabs(h, current, (team) => IssueTrackerRoute.print(IssueTrackerRoute.Documents({ search: { team } }))),
				DocumentList(h, { key: `docs:team:${current.id}`, props: { home: { _tag: "Team", team: current.id }, now: h.props.now, label: `${current.name} documents` } }),
			)),
		)
	},
})
