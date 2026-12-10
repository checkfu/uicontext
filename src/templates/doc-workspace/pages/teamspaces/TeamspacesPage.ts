import { Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Badge } from "../../../../Badge.ts"
import { Button } from "../../../../Button.ts"
import { QueryView } from "../../../../QueryView.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { sx } from "../../../../Sx.ts"
import { color, corner, font, leading, space, stroke, weight } from "../../../../tokens.stylex.ts"
import { frame, PageBar } from "../../../../AppFrame.ts"
import { browsable, me, membersLine } from "../../domain/Doc.ts"
import { formatCount } from "../../../../domain/Format.ts"
import { GetWorkspace } from "../../queries/GetWorkspace.ts"
import { ReloadDocs } from "../../queries/ReloadDocs.ts"
import { pageHref, SIDEBAR, teamspaceHref } from "../../routes.ts"
import { DocsLive } from "../../services/Docs.ts"
import { AskToJoin, EditTeamspace } from "../../writes.ts"

// `/teamspaces`: every teamspace the person may find. The ones they're in open; an open one joins
// at once and its pages join the sidebar; a closed one asks its owners. A private one they aren't
// in isn't listed.

const TeamspacesMessage = UiSchema.TaggedEnum({
	ClickedRetry: {},
	ClickedJoin: { teamspace: Schema.String },
	ClickedAsk: { teamspace: Schema.String },
})

const styles = stylex.create({
	body: { width: "100%", maxWidth: 760, marginInline: "auto", boxSizing: "border-box", paddingInline: { default: space.xl, "@container (max-width: 639px)": space.lg }, paddingBlock: space.xl, display: "grid", gap: space.lg },
	hint: { margin: 0, color: color.muted, fontSize: font.sm, lineHeight: leading.body },
	list: { listStyle: "none", margin: 0, padding: 0, display: "grid", gap: space.sm },
	item: {
		display: "grid", gridTemplateColumns: "auto minmax(0, 1fr) auto", alignItems: "center", columnGap: space.md, padding: space.md,
		borderRadius: corner.control, boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}`,
	},
	icon: { fontSize: 28, lineHeight: leading.solid },
	text: { display: "grid", gap: space.xxs, minWidth: 0 },
	nameRow: { display: "flex", alignItems: "center", gap: space.sm, flexWrap: "wrap" },
	name: { margin: 0, fontSize: font.base, fontWeight: weight.semibold },
	link: { color: "inherit", textDecoration: { default: "none", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "underline" } } },
	description: { margin: 0, color: color.muted, fontSize: font.sm, lineHeight: leading.body },
	members: { margin: 0, color: color.faint, fontSize: font.xs },
})

const TeamspacesPageNoDeps = Html.component({
	name: "TeamspacesPage",
	props: Schema.Struct({}),
	model: Schema.Struct({}),
	message: TeamspacesMessage,
	queries: { workspace: { query: GetWorkspace, args: () => ({}) } },
}).make({
	init: () => ({}),
	update: {
		ClickedRetry: ($) => $.run(ReloadDocs.make()),
		ClickedJoin: ($, { teamspace }) => $.run(EditTeamspace.make({ teamspace, add: me.id })),
		ClickedAsk: ($, { teamspace }) => $.run(AskToJoin.make({ teamspace })),
	},
	view: (h) => {
		const bar = PageBar(h, { sidebarId: SIDEBAR, trail: [{ label: "Teamspaces" }] })
		const workspace = h.queries.workspace
		if (!AsyncResult.isSuccess(workspace)) {
			return h.div.attrs(sx(frame.page)).children(bar, QueryView(h, workspace, {
				label: "Loading teamspaces",
				fill: true,
				loading: () => h.div.attrs(sx(styles.body)).children(SkeletonList(h, { label: "Loading teamspaces", shape: "rows", count: 5 })),
				copy: { Unreachable: "Couldn’t load the teamspaces." },
				retry: TeamspacesMessage.ClickedRetry(),
				ready: () => null,
			}))
		}
		const items = browsable(workspace.value.teamspaces, me.id, workspace.value.asked)
		return h.div.attrs(sx(frame.page)).children(bar, h.div.attrs(sx(frame.scroll)).children(h.div.attrs(sx(styles.body)).children(
			h.p.attrs(sx(styles.hint)).children("Join a teamspace to see its pages in the sidebar. A closed one asks its owners first."),
			h.ul.attrs({ "aria-label": "Teamspaces", ...sx(styles.list) }).children(...items.map(({ teamspace: t, standing }) =>
				h.li.key(t.id).attrs({ "data-testid": `teamspace-${t.id}`, ...sx(styles.item) }).children(
					h.span.attrs({ "aria-hidden": "true", ...sx(styles.icon) }).children(t.icon),
					h.div.attrs(sx(styles.text)).children(
						h.div.attrs(sx(styles.nameRow)).children(
							h.h2.attrs(sx(styles.name)).children(standing === "member" ? h.a.attrs({ href: pageHref(t.page), ...sx(styles.link) }).children(t.name) : t.name),
							t.access === "closed" && Badge(h, { size: "sm" }).children("Closed"),
						),
						h.p.attrs(sx(styles.description)).children(t.description),
						h.p.attrs(sx(styles.members)).children(`${formatCount(t.members.length, "member")} · ${membersLine(t)}`),
					),
					standing === "member"
						? h.a.attrs({ href: teamspaceHref(t.id), ...sx(styles.hint) }).children("Members")
						: standing === "join"
							? Button(h, { size: "sm", tone: "primary" }).attrs({ "aria-label": `Join ${t.name}` }).on("click", TeamspacesMessage.ClickedJoin({ teamspace: t.id })).children("Join")
							: standing === "ask"
								? Button(h, { size: "sm" }).attrs({ "aria-label": `Ask to join ${t.name}` }).on("click", TeamspacesMessage.ClickedAsk({ teamspace: t.id })).children("Ask to join")
								: h.span.attrs(sx(styles.hint)).children("Asked"),
				))),
		)))
	},
})

export const TeamspacesPage = TeamspacesPageNoDeps.pipe(Component.provide(Layer.mergeAll(GetWorkspace.layer, EditTeamspace.layer, AskToJoin.layer).pipe(Layer.provide(DocsLive))))
