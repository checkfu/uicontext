import * as Native from "@effect/ui-native/Native"
import { Command, Component, Router, UiSchema } from "effect/ui"
import { Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Button } from "../../../../native/Button.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { LargeTitle, PageProp, pageScroll } from "../../../../native/LargeTitle.ts"
import { SegmentedControl } from "../../../../native/SegmentedControl.ts"
import { SkeletonList } from "../../../../native/Skeleton.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { ViewList } from "../../../../native/ViewMark.ts"
import { ListProjectViews, ListViews } from "../../queries/ListViews.ts"
import { ReloadIssues } from "../../queries/ReloadIssues.ts"
import { IssueTrackerRoute, MINE, projectsRoute } from "../../routes.ts"
import { IssuesLive } from "../../services/Issues.ts"

// Every saved view on a phone: the issues' or the projects', each with its mark and who sees it. A
// tap opens the view where it lives.

const ViewsMessage = UiSchema.TaggedEnum({
	PickedTab: { tab: Schema.String },
	PressedView: { id: Schema.String },
	PressedRetry: {},
})

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	content: { gap: t.space.lg, padding: t.space.lg, paddingBottom: t.space.xxl },
	list: { marginHorizontal: -t.space.lg },
	problem: { ...t.type.body, color: t.color.danger },
} as const))

const ViewsScreenNoDeps = Native.component({
	name: "TrackerViews",
	props: Schema.Struct({ tab: Schema.Literals(["issues", "projects"]), page: Schema.optional(PageProp) }),
	model: Schema.Struct({}),
	message: ViewsMessage,
	reads: { theme: themeSource },
	queries: {
		views: { query: ListViews, args: () => ({}) },
		projectViews: { query: ListProjectViews, args: () => ({}) },
	},
}).make({
	init: () => ({}),
	update: {
		PickedTab: ($, { tab }) => $.run(Router.replace(IssueTrackerRoute, IssueTrackerRoute.Views(tab === "projects" ? { search: { tab: "projects" } } : {})).pipe(Command.asNoop)),
		PressedView: ($, { id }) => {
			if ($.props.tab === "projects") return $.run(Router.push(IssueTrackerRoute, projectsRoute(id, AsyncResult.getOrElse($.queries.projectViews, () => [])[0]?.id)).pipe(Command.asNoop))
			const first = AsyncResult.getOrElse($.queries.views, () => []).find((v) => !v.id.startsWith(MINE))?.id
			return $.run(Router.push(IssueTrackerRoute, id === first ? IssueTrackerRoute.Issues() : IssueTrackerRoute.View({ params: { view: id } })).pipe(Command.asNoop))
		},
		PressedRetry: ($) => $.run(ReloadIssues.make()),
	},
	view: (h) => {
		const s = styles(themeOf(h))
		const { tab, page } = h.props
		const result = AsyncResult.all({ views: h.queries.views, projectViews: h.queries.projectViews })
		const shown = tab === "projects"
			? AsyncResult.getOrElse(h.queries.projectViews, () => [])
			// My issues' own tabs stay on My issues
			: AsyncResult.getOrElse(h.queries.views, () => []).filter((v) => !v.id.startsWith(MINE))
		const body = AsyncResult.isFailure(result)
			? [h.text.style(s.problem).prop("role", "alert").children("Couldn't load the views."), Button(h, { label: "Try again", emphasis: "outline", onPress: ViewsMessage.PressedRetry() })]
			: !AsyncResult.isSuccess(result) ? [SkeletonList(h, { label: "Loading views", count: 4 })]
			: shown.length === 0 ? [EmptyState(h, { art: "views", title: "No saved views yet", hint: `Filter or arrange ${tab === "projects" ? "the projects" : "a list of issues"}, then save it as a view. It shows here.` })]
			: [h.view.style(s.list).children(ViewList(h, { label: tab === "projects" ? "Project views" : "Issue views", views: shown, onOpen: (id) => ViewsMessage.PressedView({ id }) }))]
		return h.scroll.style(s.screen).pipe(pageScroll(h, page)).children(
			LargeTitle(h, page),
			h.view.style(s.content).children(
				SegmentedControl(h, { value: tab, label: "Views", fullWidth: true, options: [{ value: "issues", label: "Issues" }, { value: "projects", label: "Projects" }], onChange: (value) => ViewsMessage.PickedTab({ tab: value }), testID: "views-tab" }),
				...body,
			),
		)
	},
})

export const ViewsScreen = ViewsScreenNoDeps.pipe(Component.provide(Layer.mergeAll(ListViews.layer, ListProjectViews.layer).pipe(Layer.provide(IssuesLive))))
