import { Command, Component, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Board, type BoardEvents } from "../../../../Board.ts"
import { accepted, Outcome, refused } from "../../../../domain/Outcome.ts"
import { withinCompleted } from "../../../../domain/Completion.ts"
import { View, viewOf } from "../../../../domain/Record.ts"
import { Button } from "../../../../Button.ts"
import { filterItems, ViewToolbar } from "../../../../Filter.ts"
import { RecordList, type RecordListEvents } from "../../../../RecordList.ts"
import { showToast, ToastProvider } from "../../../../Toast.ts"
import { ProjectEditor } from "../../components/ProjectEditor.ts"
import { QueryView } from "../../../../QueryView.ts"
import { EmptyState } from "../../../../States.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { Timeline } from "../../../../Timeline.ts"
import { sx } from "../../../../Sx.ts"
import { color, space, stroke } from "../../../../tokens.stylex.ts"
import { frame, PageBar } from "../../../../AppFrame.ts"
import { commandOf, navigationCommands } from "../../commands.ts"
import { PageEvents } from "../../components/scope.ts"
import { TrackerCommands } from "../../components/TrackerCommands.ts"
import { addDays, draftOf, emptyWorkspace, ProjectDraft, withPriority, withStatus } from "../../domain/Workspace.ts"
import { SaveProject } from "../../writes.ts"
import { defaultProjectsView, projectBoardCard, projectCompletion, projectFields, projectRecords } from "../../domain/ProjectBoard.ts"
import { GetWorkspace } from "../../queries/GetWorkspace.ts"
import { ListIssues } from "../../queries/ListIssues.ts"
import { ListViews } from "../../queries/ListViews.ts"
import { ReloadIssues } from "../../queries/ReloadIssues.ts"
import { IssueTrackerRoute, SIDEBAR } from "../../routes.ts"
import { IssuesLive } from "../../services/Issues.ts"
import { only } from "../../../../Emit.ts"
import { localeOf, localeSource } from "../../../../Locale.ts"

// `/projects`: every project as a list, on a board by status (drag a card to change it), or on a
// timeline with its milestones. Display picks the layout, grouping, order, whether finished projects
// show, and which properties do. Status and priority change in place; a name opens its page.

export const ProjectsPageMessage = UiSchema.TaggedEnum({
	RequestedView: { view: View },
	RequestedSave: { request: Schema.String, project: Schema.String, draft: ProjectDraft },
	SettledSave: { request: Schema.String, reason: Schema.NullOr(Schema.String) },
	ClickedNewProject: {},
	ClosedNewProject: {},
	CreatedProject: { id: Schema.String, name: Schema.String },
	RequestedOpen: { item: Schema.String },
	RequestedCommand: { id: Schema.String },
	ClickedRetry: {},
})
type ProjectsPageMessage = typeof ProjectsPageMessage.Type

const styles = stylex.create({
	bar: { paddingInline: { default: space.xl, "@container (max-width: 639px)": space.lg }, paddingTop: space.md, borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line },
	stage: { position: "relative", display: "flex", flexDirection: "column", flexGrow: 1, minWidth: 0, minHeight: 0, overflow: "auto", overscrollBehavior: "contain" },
	timeline: { display: "flex", flexDirection: "column", flexGrow: 1, minHeight: 360, padding: space.md },
	loading: { padding: space.xl },
})

// priority bars before the name; the rest on the end side, the least needed ones wide-only
const listColumns = [
	{ key: "priority", at: "start" as const, iconOnly: true },
	{ key: "status", wide: true, width: 100 },
	{ key: "health", width: 92 },
	{ key: "milestone", wide: true, width: 120 },
	{ key: "labels", wide: true, width: 132 },
	{ key: "lead", iconOnly: true },
	{ key: "start", wide: true },
	{ key: "target", wide: true },
	{ key: "progress" },
]

const startView = viewOf(defaultProjectsView, "list")

export const ProjectsPageNoDeps = Html.component({
	name: "ProjectsPage",
	props: Schema.Struct({ now: Schema.String }),
	model: Schema.Struct({ view: View, creating: Schema.Boolean, outcomes: Schema.Array(Outcome) }),
	message: ProjectsPageMessage,
	events: PageEvents,
	reads: { locale: localeSource, toast: { provider: ToastProvider, optional: true } },
	queries: {
		issues: { query: ListIssues, args: () => ({}) },
		views: { query: ListViews, args: () => ({}) },
		workspace: { query: GetWorkspace, args: () => ({}) },
	},
}).make({
	init: () => ({ view: startView, creating: false, outcomes: [] }),
	update: {
		RequestedView: ($, { view }) => $.evolve({ view }),
		RequestedSave: ($, { request, project, draft }) =>
			$.run(SaveProject.make({ id: project, draft }).pipe(Command.match({
				onSuccess: () => ProjectsPageMessage.SettledSave({ request, reason: null }),
				onFailure: ({ reason }) => ProjectsPageMessage.SettledSave({ request, reason }),
			}))),
		SettledSave: ($, { request, reason }) => $.evolve({ outcomes: [...$.model.outcomes.filter((o) => o.request !== request).slice(-20), reason === null ? accepted(request) : refused(request, reason)] }),
		ClickedNewProject: ($) => $.evolve({ creating: true }),
		ClosedNewProject: ($) => $.evolve({ creating: false }),
		CreatedProject: ($, { id, name }) => $.evolve({ creating: false })
			.send(ToastProvider, showToast({ id: `project:${id}`, title: `Created ${name}`, variant: "success" }))
			.run(Router.push(IssueTrackerRoute, IssueTrackerRoute.Project({ params: { id } })).pipe(Command.asNoop)),
		RequestedOpen: ($, { item }) => $.run(Router.push(IssueTrackerRoute, IssueTrackerRoute.Project({ params: { id: item } })).pipe(Command.asNoop)),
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
	view: (h, model) => {
		const { now } = h.props
		const { view } = model
		const today = now.slice(0, 10)
		const locale = localeOf(h, undefined) ?? "en-US"
		const issues = AsyncResult.getOrElse(h.queries.issues, () => [])
		const workspace = AsyncResult.getOrElse(h.queries.workspace, () => emptyWorkspace)
		const projects = workspace.projects
		const fields = projectFields(workspace)
		const all = projectRecords(projects, issues, workspace, now, (id) => IssueTrackerRoute.print(IssueTrackerRoute.Project({ params: { id } })))
		// finished projects outside Display's window leave first, as the list does it
		const records = withinCompleted(all, view, projectCompletion, today)
		const shown = filterItems(records, view.filter, fields)
		const edits = only<RecordListEvents | BoardEvents, ProjectsPageMessage>({
			RequestedOpen: ({ item }) => ProjectsPageMessage.RequestedOpen({ item }),
			RequestedView: ({ view }) => ProjectsPageMessage.RequestedView({ view }),
			RequestedEdit: ({ request, item, key, value }) => {
				const project = projects.find((p) => p.id === item)
				if (project === undefined) return undefined
				if (key === "status" && typeof value === "string") return ProjectsPageMessage.RequestedSave({ request, project: item, draft: withStatus(draftOf(project), workspace.projectStatuses, value) })
				if (key === "priority") return ProjectsPageMessage.RequestedSave({ request, project: item, draft: withPriority(draftOf(project), typeof value === "string" ? value : "") })
				return undefined
			},
		})
		const ready = () => {
			if (view.layout === "board") {
				return Board(h, {
					key: "projects-board",
					props: {
						label: "Projects", agentId: "issue-tracker-projects-board", noun: { one: "project", other: "projects" },
						records, fields, view: { ...view, groupBy: view.groupBy ?? "status" }, card: projectBoardCard.filter((c) => !view.hidden.includes(c.key)), columnWidth: "narrow", outcomes: model.outcomes, locale,
					},
					onEmit: edits,
				})
			}
			if (view.layout === "timeline") {
				return h.div.attrs(sx(styles.timeline)).children(Timeline(h, {
					key: "projects-timeline",
					props: {
						label: "Projects", agentId: "issue-tracker-projects-timeline", records: shown, fields, view: { start: "start", end: "target" }, bar: ["lead"],
						from: addDays(now, -60), to: addDays(now, 120), scale: "month", today, locale,
						readOnly: "Change a project’s dates on its page.",
						milestones: projects.filter((p) => shown.some((r) => r.id === p.id)).flatMap((p) => p.milestones.map((m) => ({ id: m.id, label: `${p.name}: ${m.name}`, date: m.target }))),
					},
					onEmit: only({ RequestedOpen: ({ item }) => ProjectsPageMessage.RequestedOpen({ item }) }),
				}))
			}
			return RecordList(h, {
				key: "projects-list",
				props: {
					label: "Projects", agentId: "issue-tracker-projects-list", records, fields, view, columns: listColumns, selectable: false, completion: projectCompletion, today,
					outcomes: model.outcomes, noun: { one: "project", other: "projects" }, locale,
					empty: { title: "No projects match", hint: "Change the filter, or show finished projects in Display." },
				},
				onEmit: edits,
			})
		}
		return h.div.attrs(sx(frame.page)).children(
			model.creating && ProjectEditor(h, {
				key: "new-project",
				props: { project: null, projects, me: "kwame", now },
				onEmit: { Saved: ({ id, name }) => ProjectsPageMessage.CreatedProject({ id, name }), Trashed: () => ProjectsPageMessage.ClosedNewProject(), Closed: () => ProjectsPageMessage.ClosedNewProject() },
			}),
			PageBar(h, { sidebarId: SIDEBAR, trail: [{ label: "Projects" }], actions: [Button(h, { emphasis: "ghost" }).attr("type", "button").on("click", ProjectsPageMessage.ClickedNewProject()).children("New project")] }),
			projects.length > 0 && h.div.attrs(sx(styles.bar)).children(ViewToolbar(h, {
				props: {
					label: "Projects", agentId: "issue-tracker-projects-view", fields, view, layouts: ["list", "board", "timeline"], display: true, defaultView: defaultProjectsView,
					completion: projectCompletion, items: all, today, locale,
					count: !AsyncResult.isSuccess(h.queries.workspace) ? undefined : { shown: shown.length, total: all.length, noun: { one: "project", other: "projects" } },
				},
				onEmit: only({ RequestedView: ({ view }) => ProjectsPageMessage.RequestedView({ view }) }),
			})),
			h.div.attrs(sx(styles.stage)).children(QueryView(h, AsyncResult.all({ issues: h.queries.issues, workspace: h.queries.workspace }), {
				label: "Loading projects",
				fill: true,
				loading: () => h.div.attrs(sx(styles.loading)).children(SkeletonList(h, { label: "Loading projects", shape: "rows", count: 3 })),
				isEmpty: () => projects.length === 0,
				empty: () => EmptyState(h, { headingLevel: 2, title: "No projects yet", hint: "A project groups issues toward one outcome and a date." }),
				copy: { Unreachable: "Couldn’t load the projects." },
				retry: ProjectsPageMessage.ClickedRetry(),
				ready,
			})),
			TrackerCommands(h, {
				commands: navigationCommands(issues, AsyncResult.getOrElse(h.queries.views, () => []), workspace, now),
				onCommand: (id) => ProjectsPageMessage.RequestedCommand({ id }),
			}),
		)
	},
})

export const ProjectsPage = ProjectsPageNoDeps.pipe(Component.provide(
	Layer.mergeAll(ListIssues.layer, ListViews.layer, GetWorkspace.layer, SaveProject.layer).pipe(Layer.provide(IssuesLive)),
))
