import { Command, Component, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { frame, PageBar } from "../../../../AppFrame.ts"
import { QueryView } from "../../../../QueryView.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { EmptyState } from "../../../../States.ts"
import { sx } from "../../../../Sx.ts"
import { Tabs } from "../../../../Tabs.ts"
import { space } from "../../../../tokens.stylex.ts"
import { ViewList } from "../../../../ViewMark.ts"
import { ListProjectViews, ListViews } from "../../queries/ListViews.ts"
import { ReloadIssues } from "../../queries/ReloadIssues.ts"
import { IssueTrackerRoute, MINE, projectsRoute, SIDEBAR, viewHref } from "../../routes.ts"
import { IssuesLive } from "../../services/Issues.ts"

// `/views`: every saved view, the issues' and the projects', each with its mark and who sees it. A
// view opens where it lives; a new one is saved from a list.

const ViewsPageMessage = UiSchema.TaggedEnum({
	SelectedTab: { tab: Schema.String },
	ClickedRetry: {},
})

const styles = stylex.create({
	body: { width: "100%", maxWidth: 720, marginInline: "auto", paddingBlock: space.xl, paddingInline: { default: space.xxl, "@container (max-width: 639px)": space.lg }, boxSizing: "border-box", display: "grid", alignContent: "start", gap: space.lg },
})

export const ViewsPageNoDeps = Html.component({
	name: "TrackerViewsPage",
	props: Schema.Struct({ tab: Schema.Literals(["issues", "projects"]) }),
	model: Schema.Struct({}),
	message: ViewsPageMessage,
	queries: {
		views: { query: ListViews, args: () => ({}) },
		projectViews: { query: ListProjectViews, args: () => ({}) },
	},
}).make({
	init: () => ({}),
	update: {
		SelectedTab: ($, { tab }) => $.run(Router.push(IssueTrackerRoute, IssueTrackerRoute.Views(tab === "projects" ? { search: { tab: "projects" } } : {})).pipe(Command.asNoop)),
		ClickedRetry: ($) => $.run(ReloadIssues.make()),
	},
	view: (h) => {
		const { tab } = h.props
		// My issues' own tabs stay on My issues
		const issueViews = AsyncResult.getOrElse(h.queries.views, () => []).filter((v) => !v.id.startsWith(MINE))
		const projectViews = AsyncResult.getOrElse(h.queries.projectViews, () => [])
		const empty = (where: string) => EmptyState(h, { headingLevel: 2, art: "views", title: "No saved views yet", hint: `Filter or arrange ${where}, then save it as a view. It shows here.` })
		const list = (label: string, views: ReadonlyArray<(typeof issueViews)[number]>, hrefOf: (id: string) => string, where: string) =>
			views.length === 0 ? empty(where) : ViewList(h, { label, views, hrefOf })
		const first = issueViews[0]?.id
		return h.div.attrs(sx(frame.page)).children(
			PageBar(h, { sidebarId: SIDEBAR, trail: [{ label: "Views" }] }),
			h.div.attrs(sx(frame.scroll)).children(h.div.attrs(sx(styles.body)).children(Tabs(h, {
				label: "Views",
				value: tab,
				items: [{ value: "issues", label: "Issues" }, { value: "projects", label: "Projects" }],
				onChange: (tab) => ViewsPageMessage.SelectedTab({ tab }),
				panel: () => QueryView(h, AsyncResult.all({ views: h.queries.views, projectViews: h.queries.projectViews }), {
					label: "Loading views",
					loading: () => SkeletonList(h, { label: "Loading views", shape: "rows", count: 4 }),
					copy: { Unreachable: "Couldn’t load the views." },
					retry: ViewsPageMessage.ClickedRetry(),
					ready: () => tab === "projects"
						? list("Project views", projectViews, (id) => IssueTrackerRoute.print(projectsRoute(id, projectViews[0]?.id)), "the projects")
						: list("Issue views", issueViews, (id) => viewHref(id, first), "a list of issues"),
				}),
			}))),
		)
	},
})

export const ViewsPage = ViewsPageNoDeps.pipe(Component.provide(Layer.mergeAll(ListViews.layer, ListProjectViews.layer).pipe(Layer.provide(IssuesLive))))
