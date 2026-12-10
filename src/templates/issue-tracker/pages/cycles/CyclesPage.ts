import { Command, Component, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { QueryView } from "../../../../QueryView.ts"
import { EmptyState } from "../../../../States.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { sx } from "../../../../Sx.ts"
import { space } from "../../../../tokens.stylex.ts"
import { frame, PageBar } from "../../../../AppFrame.ts"
import { commandOf, navigationCommands } from "../../commands.ts"
import { cycleEntry, CycleProgress } from "../../components/CycleProgress.ts"
import { CycleTimeline, timelineOrder } from "../../../../Cycles.ts"
import { PageEvents } from "../../components/scope.ts"
import { TrackerCommands } from "../../components/TrackerCommands.ts"
import { emptyWorkspace } from "../../domain/Workspace.ts"
import { GetWorkspace } from "../../queries/GetWorkspace.ts"
import { ListIssues } from "../../queries/ListIssues.ts"
import { ListViews } from "../../queries/ListViews.ts"
import { ReloadIssues } from "../../queries/ReloadIssues.ts"
import { IssueTrackerRoute, SIDEBAR } from "../../routes.ts"
import { IssuesLive } from "../../services/Issues.ts"
import { localeOf, localeSource } from "../../../../Locale.ts"

// `/cycles`: the kit's timeline of cycles, newest first, each with how full it is against the team's
// capacity and its scope; the current one opens out into its burn-up. A cycle's name opens its page,
// where its issues are and its unfinished work moves to the next.

export const CyclesPageMessage = UiSchema.TaggedEnum({
	RequestedCommand: { id: Schema.String },
	ClickedRetry: {},
})

const styles = stylex.create({
	body: { width: "100%", maxWidth: 1080, marginInline: "auto", paddingBlock: space.xl, paddingInline: { default: space.xl, "@container (max-width: 639px)": space.lg }, boxSizing: "border-box" },
	loading: { padding: space.xl },
})

export const CyclesPageNoDeps = Html.component({
	name: "CyclesPage",
	props: Schema.Struct({ now: Schema.String }),
	model: Schema.Struct({}),
	message: CyclesPageMessage,
	events: PageEvents,
	reads: { locale: localeSource },
	queries: {
		issues: { query: ListIssues, args: () => ({}) },
		views: { query: ListViews, args: () => ({}) },
		workspace: { query: GetWorkspace, args: () => ({}) },
	},
}).make({
	init: () => ({}),
	update: {
		ClickedRetry: ($) => $.run(ReloadIssues.make()),
		RequestedCommand: ($, { id }) => {
			const command = commandOf(id)
			switch (command?._tag) {
				case "go": return $.run(Router.push(IssueTrackerRoute, command.route).pipe(Command.asNoop))
				case "create": return $.emit(PageEvents.RequestedCreate({ values: {} }))
				case "shortcuts": return $.emit(PageEvents.RequestedShortcuts())
				default: return $.model
			}
		},
	},
	view: (h) => {
		const { now } = h.props
		const issues = AsyncResult.getOrElse(h.queries.issues, () => [])
		const workspace = AsyncResult.getOrElse(h.queries.workspace, () => emptyWorkspace)
		const cycles = timelineOrder(workspace.cycles.map((c) => cycleEntry(c, issues, workspace.states)))
		return h.div.attrs(sx(frame.page)).children(
			PageBar(h, { sidebarId: SIDEBAR, trail: [{ label: "Cycles" }] }),
			h.div.attrs(sx(frame.scroll)).children(h.div.attrs(sx(styles.body)).children(
				QueryView(h, AsyncResult.all({ issues: h.queries.issues, workspace: h.queries.workspace }), {
					label: "Loading cycles",
					fill: true,
					loading: () => h.div.attrs(sx(styles.loading)).children(SkeletonList(h, { label: "Loading cycles", shape: "rows", count: 3 })),
					isEmpty: () => cycles.length === 0,
					empty: () => EmptyState(h, { headingLevel: 2, title: "No cycles yet", hint: "Cycles are two-week stretches of planned work. Your backend creates them." }),
					copy: { Unreachable: "Couldn’t load the cycles." },
					retry: CyclesPageMessage.ClickedRetry(),
					ready: () => CycleTimeline(h, {
						label: "Cycles",
						cycles,
						now,
						href: (c) => IssueTrackerRoute.print(IssueTrackerRoute.Cycle({ params: { id: c.id } })),
						detail: (c, state) => {
							const cycle = workspace.cycles.find((w) => w.id === c.id)
							return state === "current" && cycle !== undefined && CycleProgress(h, { cycle, issues, states: workspace.states, now, height: 200 })
						},
						locale: localeOf(h, undefined) ?? "en-US",
					}),
				}),
			)),
			TrackerCommands(h, {
				commands: navigationCommands(issues, AsyncResult.getOrElse(h.queries.views, () => []), workspace, now),
				onCommand: (id) => CyclesPageMessage.RequestedCommand({ id }),
			}),
		)
	},
})

export const CyclesPage = CyclesPageNoDeps.pipe(Component.provide(
	Layer.mergeAll(ListIssues.layer, ListViews.layer, GetWorkspace.layer).pipe(Layer.provide(IssuesLive)),
))
